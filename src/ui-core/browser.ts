/** A página está numa janela anônima (a extensão precisa ter “Permitir no modo anônimo”). */
export function inIncognito(): boolean { try { return chrome.extension.inIncognitoContext === true; } catch { return false; } }

/** Abrir páginas e pedir permissões opcionais (APIs de navegador que não são dados da extensão). */
export function openUrl(url: string, background = false): void {
  if (background) { try { void chrome.tabs.create({ url, active: false }); return; } catch { /* cai para window.open */ } }
  window.open(url, '_blank', 'noopener');
}
/** Abre na aba atual (navega a página que chamou). */
export function openSame(url: string): void { window.location.assign(url); }
/** Abre numa janela anônima. Falha com mensagem útil se o navegador não permitir (extensão sem acesso ao modo anônimo). */
export async function openIncognito(url: string): Promise<void> {
  try { await chrome.windows.create({ url, incognito: true }); }
  catch (e) {
    let allowed: boolean | null = null; try { allowed = await chrome.extension.isAllowedIncognitoAccess(); } catch { /* sem a API */ }
    throw new Error(allowed === false ? 'Para abrir em janela anônima, ative “Permitir no modo anônimo” nos detalhes da extensão (chrome://extensions).' : `Não foi possível abrir a janela anônima${e instanceof Error && e.message ? `: ${e.message}` : '.'}`);
  }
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

/** Permissão `tabs` (para ler as abas abertas). Chamar DIRETO de um clique, antes de qualquer await. */
export function requestTabsPermission(): Promise<boolean> {
  try { return chrome.permissions.request({ permissions: ['tabs'] }); } catch { return Promise.resolve(false); }
}
export async function hasTabsPermission(): Promise<boolean> {
  try { return await chrome.permissions.contains({ permissions: ['tabs'] }); } catch { return false; }
}
/** Abas http(s) abertas em todas as janelas (precisa da permissão `tabs`). */
export async function listOpenTabs(): Promise<Array<{ url: string; title: string; favIconUrl?: string }>> {
  const tabs = await chrome.tabs.query({});
  return tabs.filter((t) => t.url && /^https?:/i.test(t.url)).map((t) => ({ url: t.url as string, title: t.title ?? t.url ?? '', favIconUrl: t.favIconUrl }));
}
/** Abre vários endereços em novas abas da janela atual. */
export async function openMany(urls: string[]): Promise<void> {
  for (const [i, url] of urls.entries()) await chrome.tabs.create({ url, active: i === 0 });
}

/** Permissões opcionais que a Tela de Permissões gerencia. */
export type OptionalPermission = 'topSites' | 'tabs' | 'history' | 'hosts';
const optArg = (p: OptionalPermission): chrome.permissions.Permissions => (p === 'hosts' ? { origins: ['<all_urls>'] } : { permissions: [p] });
export async function hasOptionalPermission(p: OptionalPermission): Promise<boolean> {
  try { return await chrome.permissions.contains(optArg(p)); } catch { return false; }
}
/** Chamar DIRETO de um clique, antes de qualquer await. */
export function grantOptionalPermission(p: OptionalPermission): Promise<boolean> {
  try { return chrome.permissions.request(optArg(p)); } catch { return Promise.resolve(false); }
}
export async function revokeOptionalPermission(p: OptionalPermission): Promise<boolean> {
  try { return await chrome.permissions.remove(optArg(p)); } catch { return false; }
}
