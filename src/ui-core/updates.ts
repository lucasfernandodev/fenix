import { useCallback, useEffect, useState } from 'react';
import { APPLIED_KEY, CHECK_KEY, parseApplied, parseCheck, type Applied, type CheckResult } from '@/core/updates';
import { reloadExtension } from './extension';

export interface SelfInfo { id: string; version: string; installType?: string; updateUrl?: string; manifestUpdateUrl?: string; enabled?: boolean }

/** Dados da própria extensão pelas APIs do Chrome (`management.getSelf` não precisa de permissão). */
export async function readSelf(): Promise<SelfInfo> {
  const m = chrome.runtime.getManifest() as chrome.runtime.Manifest & { update_url?: string };
  const base: SelfInfo = { id: chrome.runtime.id, version: m.version, manifestUpdateUrl: m.update_url };
  try { const s = await chrome.management.getSelf(); return { ...base, installType: s.installType, updateUrl: s.updateUrl, enabled: s.enabled }; } catch { return base; }
}

/** Pede ao Chrome para consultar o endereço de atualização agora (`runtime.requestUpdateCheck`) e guarda o resultado. */
export async function checkForUpdate(): Promise<CheckResult> {
  let r: CheckResult;
  try {
    const res = await chrome.runtime.requestUpdateCheck();
    r = { status: res.status as CheckResult['status'], version: res.version, at: Date.now() };
  } catch (e) { r = { status: 'error', error: (e as Error)?.message || String(e), at: Date.now() }; }
  try { await chrome.storage.local.set({ [CHECK_KEY]: r }); } catch { /* sem storage */ }
  return r;
}

export { reloadExtension as applyUpdate };

/** Estado da página: última verificação, última atualização aplicada (gravada pelo serviço) e atualização já baixada (`runtime.onUpdateAvailable`). */
export function useUpdateState() {
  const [last, setLast] = useState<CheckResult | null>(null);
  const [applied, setApplied] = useState<Applied | null>(null);
  const [pending, setPending] = useState<string | null>(null);
  const reload = useCallback(async () => {
    try { const r = await chrome.storage.local.get([CHECK_KEY, APPLIED_KEY]); setLast(parseCheck(r[CHECK_KEY])); setApplied(parseApplied(r[APPLIED_KEY])); } catch { /* sem storage */ }
  }, []);
  useEffect(() => {
    void reload();
    const onUpdate = (d: { version: string }) => setPending(d.version);
    try { chrome.runtime.onUpdateAvailable.addListener(onUpdate); } catch { /* sem a API */ }
    return () => { try { chrome.runtime.onUpdateAvailable.removeListener(onUpdate); } catch { /* ok */ } };
  }, [reload]);
  return { last, applied, pending, setLast, refresh: reload };
}
