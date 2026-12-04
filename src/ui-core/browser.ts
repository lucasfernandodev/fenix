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

/** Baixa um texto como arquivo (a página é quem baixa: o service worker não tem DOM). */
export function downloadText(filename: string, text: string, mime = 'application/json'): void {
  const url = URL.createObjectURL(new Blob([text], { type: `${mime};charset=utf-8` }));
  const a = document.createElement('a'); a.href = url; a.download = filename; document.body.appendChild(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 10_000);
}
export const fmtBytes = (n: number): string => (n > 1_048_576 ? `${(n / 1_048_576).toFixed(1)} MB` : `${Math.max(1, Math.round(n / 1024))} KB`);

/** Acesso a sites para verificar links. Chamar DIRETO de um clique, antes de qualquer await. */
export function requestHostAccess(): Promise<boolean> {
  try { return chrome.permissions.request({ origins: ['<all_urls>'] }); } catch { return Promise.resolve(false); }
}
export async function hasHostAccess(): Promise<boolean> {
  try { return await chrome.permissions.contains({ origins: ['<all_urls>'] }); } catch { return false; }
}
