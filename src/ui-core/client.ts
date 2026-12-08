import { MESSAGE_TAG } from '@/core/constants';
import type { ErrorCode } from '@/core/errors';
import type { Entity } from '@/core/change-bus';
import type { Runtime, RpcResult } from '@/background/runtime';

export class ApiError extends Error {
  constructor(public code: ErrorCode, message: string, public details?: unknown) { super(message); }
}

export const API_MISMATCH_EVENT = 'fenix:api-mismatch';

async function call(method: string, args: unknown[]): Promise<unknown> {
  const res = (await chrome.runtime.sendMessage({ [MESSAGE_TAG]: 'call', method, args })) as RpcResult | undefined;
  if (!res) throw new ApiError('INTERNAL', 'A extensão não respondeu. Recarregue a página.');
  if (!res.ok) {
    // o serviço em segundo plano não conhece o método: a página é mais nova que ele (extensão não recarregada)
    if (res.error.code === 'UNKNOWN_METHOD') { try { window.dispatchEvent(new Event(API_MISMATCH_EVENT)); } catch { /* sem janela */ } }
    throw new ApiError(res.error.code, res.error.message, res.error.details);
  }
  return res.value;
}

type Api = Runtime['api'];
/** `api.<namespace>.<método>(...)`: mesma forma do Runtime, tipada. A interface nunca toca banco nem chrome.* de dados. */
export const api: Api = new Proxy({}, {
  get: (_t, ns: string) => new Proxy({}, { get: (_t2, fn: string) => (...args: unknown[]) => call(`${ns}.${fn}`, args) }),
}) as Api;

export function subscribe(fn: (entities: Entity[]) => void): () => void {
  const l = (msg: unknown) => {
    const m = msg as { [k: string]: unknown } | null;
    if (m && m[MESSAGE_TAG] === 'event' && Array.isArray(m.entities)) fn(m.entities as Entity[]);
  };
  chrome.runtime.onMessage.addListener(l);
  return () => chrome.runtime.onMessage.removeListener(l);
}
