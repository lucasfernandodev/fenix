/** Ícone do site pelo cache do próprio Chrome (permissão "favicon"); nada é pedido à rede. */
export function faviconUrl(pageUrl: string, size = 32): string {
  try { return `chrome-extension://${chrome.runtime.id}/_favicon/?pageUrl=${encodeURIComponent(pageUrl)}&size=${size}`; } catch { return ''; }
}
