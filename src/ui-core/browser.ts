/** Abrir páginas e pedir permissões opcionais (APIs de navegador que não são dados da extensão). */
export function openUrl(url: string, background = false): void {
  if (background) { try { void chrome.tabs.create({ url, active: false }); return; } catch { /* cai para window.open */ } }
  window.open(url, '_blank', 'noopener');
}
/** Precisa ser chamada DIRETO de um clique (gesto do usuário), antes de qualquer await. */
export function requestPermission(permission: 'history' | 'tabs' | 'topSites'): Promise<boolean> {
  try { return chrome.permissions.request({ permissions: [permission] }); } catch { return Promise.resolve(false); }
}
export const searchEngineUrl = (engine: 'g' | 'd', text: string): string =>
  (engine === 'g' ? 'https://www.google.com/search?q=' : 'https://duckduckgo.com/?q=') + encodeURIComponent(text);
