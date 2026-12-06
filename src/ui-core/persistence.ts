import { api } from './client';

const KEY = 'fenix-persist-at';
/** `navigator.storage.persist()` não existe em service worker: é pedido por uma página, no máximo a cada 24 h. */
export async function ensurePersistence(force = false): Promise<boolean | null> {
  try {
    if (!navigator.storage?.persist) return null;
    let last = 0;
    try { last = Number(window.localStorage.getItem(KEY) ?? 0); } catch { /* sem localStorage */ }
    if (!force && Date.now() - last < 24 * 3600_000) return null;
    const already = (await navigator.storage.persisted?.()) ?? false;
    const granted = already || (await navigator.storage.persist());
    try { window.localStorage.setItem(KEY, String(Date.now())); } catch { /* idem */ }
    await api.safety.notePersistence(granted);
    return granted;
  } catch { return null; }
}

export interface StorageInfo { persisted: boolean | null; unlimited: boolean; usage: number | null; quota: number | null }
/** Estado real do armazenamento da extensão: persistência concedida?, permissão `unlimitedStorage` ativa?, uso e cota. */
export async function storageInfo(): Promise<StorageInfo> {
  let persisted: boolean | null = null, usage: number | null = null, quota: number | null = null, unlimited = false;
  try { persisted = (await navigator.storage?.persisted?.()) ?? null; } catch { /* indisponível */ }
  try { const e = await navigator.storage?.estimate?.(); usage = e?.usage ?? null; quota = e?.quota ?? null; } catch { /* idem */ }
  try { unlimited = await chrome.permissions.contains({ permissions: ['unlimitedStorage'] }); } catch { unlimited = (chrome.runtime.getManifest().permissions ?? []).includes('unlimitedStorage'); }
  return { persisted, unlimited, usage, quota };
}

/** Texto do resultado do pedido de persistência. O Chrome nunca abre uma pergunta para isso: ele decide sozinho. */
export function persistenceMessage(granted: boolean | null, unlimited: boolean): { text: string; kind: 'success' | 'info' } {
  if (granted === null) return { text: 'O navegador não oferece persistência aqui.', kind: 'info' };
  if (granted) return { text: 'Armazenamento persistente concedido. Não é garantia contra desinstalação ou limpeza do perfil.', kind: 'success' };
  return {
    text: unlimited
      ? 'O Chrome não faz pergunta nenhuma para isso: ele decide sozinho e, para extensões, costuma responder “não”. Seus dados continuam protegidos contra limpeza automática pela permissão “armazenamento ilimitado”, que está ativa. Eles só somem se a extensão for removida ou se você limpar os dados dela; mantenha backups.'
      : 'O Chrome negou a persistência (ele decide sozinho, sem perguntar) e a permissão “armazenamento ilimitado” não está ativa; faça backups com frequência.',
    kind: 'info',
  };
}
