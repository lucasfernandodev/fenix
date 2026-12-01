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
