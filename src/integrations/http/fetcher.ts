import type { Fetcher } from '@/modules/checks/links';

/** Requisição "limpa": sem cookies, sem referer, sem cache. Usa o fetch do service worker (com a permissão de hosts concedida). */
export const browserFetcher: Fetcher = (url, init) =>
  fetch(url, { method: init.method, mode: init.mode, credentials: 'omit', redirect: 'follow', cache: 'no-store', referrerPolicy: 'no-referrer', signal: init.signal, headers: init.headers });

/** O acesso a sites (`<all_urls>`) foi concedido? Fora do navegador (testes) não há o que checar. */
export async function hasHostAccess(): Promise<boolean> {
  try { if (typeof chrome === 'undefined' || !chrome.permissions) return true; return await chrome.permissions.contains({ origins: ['<all_urls>'] }); } catch { return false; }
}
