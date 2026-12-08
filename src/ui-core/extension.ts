import { useCallback, useEffect, useState } from 'react';
import { APP_VERSION } from '@/core/constants';
import { reloadState, type ExtVersions, type ReloadState } from '@/core/extension-state';
import { api, API_MISMATCH_EVENT } from './client';

const manifestVersion = (): string => { try { return chrome.runtime.getManifest().version; } catch { return APP_VERSION; } };

/** Recarrega a extensão (o navegador fecha as páginas dela; as abas do Fenix precisam ser abertas de novo). */
export function reloadExtension(): void {
  void (async () => {
    // numa aba do app, guarda o endereço para o serviço reabri-la depois do recarregamento
    try { if (location.protocol === 'chrome-extension:' && !location.pathname.includes('popup')) await chrome.storage.local.set({ 'fenix:reopen': location.href }); } catch { /* sem storage */ }
    try { chrome.runtime.reload(); } catch { /* sem chrome.runtime: nada a fazer */ }
  })();
}

/** Acompanha se a extensão precisa ser recarregada: versão nova no disco, atualização pendente ou páginas/serviço incompatíveis. */
export function useReloadState(): ReloadState {
  const [v, setV] = useState<ExtVersions>({ bundle: APP_VERSION, manifest: manifestVersion() });
  const check = useCallback(async () => {
    try { const s = await api.app.status(); setV((o) => (o.worker === s.version ? o : { ...o, worker: s.version })); }
    catch { /* sem resposta agora: a próxima verificação tenta de novo */ }
  }, []);
  useEffect(() => {
    void check();
    const id = setInterval(() => void check(), 30_000);
    const onFocus = () => void check();
    const onMismatch = () => setV((o) => (o.apiMismatch ? o : { ...o, apiMismatch: true }));
    const onUpdate = (d: { version: string }) => setV((o) => ({ ...o, pending: d.version }));
    window.addEventListener('focus', onFocus); window.addEventListener(API_MISMATCH_EVENT, onMismatch);
    try { chrome.runtime.onUpdateAvailable.addListener(onUpdate); } catch { /* sem a API */ }
    return () => {
      clearInterval(id); window.removeEventListener('focus', onFocus); window.removeEventListener(API_MISMATCH_EVENT, onMismatch);
      try { chrome.runtime.onUpdateAvailable.removeListener(onUpdate); } catch { /* ok */ }
    };
  }, [check]);
  return reloadState(v);
}
