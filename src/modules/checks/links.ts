import type { Bookmark, Folder, LinkStatus, Tag } from '@/core/types';
import { isPrivateHost } from '@/core/utils/url';
import { isExcluded } from '@/modules/automation/exclusion';

export type LinkState = 'ok' | 'redirected' | 'broken' | 'server' | 'unreachable' | 'blocked';
export type Attempt = 'HEAD' | 'GET' | 'GET-retry' | 'no-cors' | 'https';
export interface LinkResult {
  bookmarkId: string; url: string; state: LinkState; code?: number; finalUrl?: string; contentType?: string;
  /** Tentativas feitas, na ordem; a última é a que deu o resultado. */
  attempts: Attempt[]; note?: string; checkedAt: number; ignored?: boolean;
}
export interface FetchInit { method: 'HEAD' | 'GET'; mode: 'cors' | 'no-cors'; signal: AbortSignal; headers?: Record<string, string> }
export type Fetcher = (url: string, init: FetchInit) => Promise<Response>;
export interface CheckOptions { timeoutMs: number; allowPrivate: boolean }

/** Desafio/proteção anti-bot (Cloudflare, AWS WAF, DataDome…): o site respondeu, só não deixou verificar — NÃO é link quebrado. */
export function isBotChallenge(res: Pick<Response, 'status' | 'headers'>): boolean {
  const h = res.headers;
  if (h.get('cf-mitigated')?.toLowerCase() === 'challenge') return true;
  if (h.get('x-amzn-waf-action')) return true;
  if (h.get('x-datadome') || h.get('x-sucuri-id') || h.get('x-px-block')) return true;
  const server = (h.get('server') ?? '').toLowerCase();
  if ((res.status === 403 || res.status === 503 || res.status === 429) && (server.includes('cloudflare') || server.includes('akamai') || server.includes('sucuri'))) return true;
  return false;
}

export function classifyResponse(res: Response, requestedUrl: string): { state: LinkState; code: number; finalUrl?: string } {
  const code = res.status;
  const finalUrl = res.url && res.url !== requestedUrl ? res.url : undefined;
  if (isBotChallenge(res) && code >= 400) return { state: 'blocked', code, finalUrl };
  if (code >= 200 && code < 300) return { state: res.redirected && finalUrl ? 'redirected' : 'ok', code, finalUrl };
  if (code >= 300 && code < 400) return { state: 'redirected', code, finalUrl };
  if (code === 401 || code === 403 || code === 429 || code === 451) return { state: 'blocked', code, finalUrl };
  if (code >= 500) return { state: 'server', code, finalUrl };
  return { state: 'broken', code, finalUrl };
}

const timed = async (f: Fetcher, url: string, method: 'HEAD' | 'GET', mode: 'cors' | 'no-cors', ms: number): Promise<Response> => {
  const ctl = new AbortController(); const t = setTimeout(() => ctl.abort(), ms);
  try { return await f(url, { method, mode, signal: ctl.signal }); } finally { clearTimeout(t); }
};

/**
 * Escalonamento: HEAD → GET → nova tentativa em falha passageira → no-cors → https (para links http).
 * Só 2xx/bloqueio terminam cedo; 404/410 em HEAD são confirmados com GET (muitos servidores respondem errado a HEAD).
 * Observação: os saltos intermediários de um redirecionamento não são validáveis no navegador; só a URL FINAL é checada.
 */
export async function checkLink(b: Pick<Bookmark, 'id' | 'url'>, fetcher: Fetcher, o: CheckOptions, now = Date.now): Promise<LinkResult> {
  const base = { bookmarkId: b.id, url: b.url, attempts: [] as Attempt[] };
  const done = (r: Omit<LinkResult, 'bookmarkId' | 'url' | 'attempts' | 'checkedAt'>): LinkResult => {
    if (r.finalUrl && !o.allowPrivate && isPrivateHost(r.finalUrl)) return { ...base, state: 'blocked', code: r.code, note: 'O destino final é um endereço de rede local; por segurança não foi seguido.', checkedAt: now() };
    return { ...base, ...r, checkedAt: now() };
  };
  const tryOne = async (url: string, method: 'HEAD' | 'GET', mode: 'cors' | 'no-cors', tag: Attempt) => { base.attempts.push(tag); return timed(fetcher, url, method, mode, o.timeoutMs); };
  const settle = (res: Response, url: string) => { const c = classifyResponse(res, url); return { ...c, contentType: res.headers.get('content-type') ?? undefined }; };

  let netErr = false; let last: ReturnType<typeof settle> | null = null;
  try {
    const head = settle(await tryOne(b.url, 'HEAD', 'cors', 'HEAD'), b.url);
    if (head.state === 'ok' || head.state === 'redirected') return done(head);
    last = head;
  } catch { netErr = true; }
  try {
    const get = settle(await tryOne(b.url, 'GET', 'cors', 'GET'), b.url); netErr = false;
    if (get.state === 'server' && base.attempts.length < 3) { // falha passageira: uma nova tentativa
      try { const again = settle(await tryOne(b.url, 'GET', 'cors', 'GET-retry'), b.url); return done(again); } catch { return done(get); }
    }
    return done(get);
  } catch {
    try { const again = settle(await tryOne(b.url, 'GET', 'cors', 'GET-retry'), b.url); return done(again); } catch { /* segue */ }
  }
  // sem resposta legível: tenta no-cors (resposta opaca prova que o servidor respondeu)
  try {
    await tryOne(b.url, 'GET', 'no-cors', 'no-cors');
    return done({ state: 'ok', note: 'O servidor respondeu, mas o navegador não deixou ler o código.' });
  } catch { /* segue */ }
  if (b.url.startsWith('http://')) {
    const https = 'https://' + b.url.slice(7);
    try { const r = settle(await tryOne(https, 'GET', 'cors', 'https'), https); if (r.state === 'ok' || r.state === 'redirected') return done({ ...r, state: 'redirected', finalUrl: https, note: 'Funciona por https.' }); } catch { /* segue */ }
  }
  void netErr;
  return last && last.state !== 'ok' ? done({ ...last }) : done({ state: 'unreachable', note: 'Sem resposta (rede, DNS, certificado ou tempo esgotado).' });
}

export interface CheckContext { folders: ReadonlyMap<string, Folder>; tags: ReadonlyMap<string, Tag>; skipAssets: boolean; allowPrivate: boolean; skipExcluded: boolean }
/** Quem nunca gera requisição: excluídos (favorito/pasta/asset) quando "pular excluídos", e hosts privados quando proibidos. */
export function selectCheckable(list: readonly Bookmark[], c: CheckContext): { run: Bookmark[]; skippedExcluded: Bookmark[]; skippedPrivate: Bookmark[] } {
  const run: Bookmark[] = [], skippedExcluded: Bookmark[] = [], skippedPrivate: Bookmark[] = [];
  for (const b of list) {
    if (!/^https?:/i.test(b.url)) continue;
    if (c.skipExcluded && isExcluded(b, c.folders, c.tags, c.skipAssets)) { skippedExcluded.push(b); continue; }
    if (!c.allowPrivate && isPrivateHost(b.url)) { skippedPrivate.push(b); continue; }
    run.push(b);
  }
  return { run, skippedExcluded, skippedPrivate };
}

export async function runChecks(list: readonly Bookmark[], fetcher: Fetcher, o: CheckOptions, concurrency: number, onResult: (r: LinkResult) => void | Promise<void>, signal?: AbortSignal): Promise<void> {
  let i = 0;
  const worker = async () => { while (!signal?.aborted) { const b = list[i++]; if (!b) return; await onResult(await checkLink(b, fetcher, o)); } };
  await Promise.all(Array.from({ length: Math.max(1, Math.min(concurrency, list.length)) }, worker));
}

/** Estado detalhado → `status` do favorito. Bloqueio anti-robô não prova nada (`not verify`); qualquer redirecionamento conta como `redirect`, mesmo que o destino esteja fora do ar. */
export function linkStatusOf(r: Pick<LinkResult, 'state' | 'finalUrl'>): LinkStatus {
  if (r.state === 'blocked') return 'not verify';
  if (r.state === 'redirected' || ((r.state === 'broken' || r.state === 'server') && r.finalUrl)) return 'redirect';
  return r.state === 'ok' ? 'working' : 'broken';
}

export const STATE_LABEL: Record<LinkState, string> = { ok: 'Funcionando', redirected: 'Redirecionado', broken: 'Quebrado', server: 'Erro do servidor', unreachable: 'Inacessível', blocked: 'Bloqueou a verificação' };
/** Corta com "..." para listas; o texto completo vai na dica. */
export const clip = (s: string, n = 32): string => (s.length > n ? s.slice(0, n) + '...' : s);
