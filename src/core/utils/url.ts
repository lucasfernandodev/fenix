const TRACKING = /^(utm_[a-z0-9_]+|fbclid|gclid|dclid|msclkid|mc_cid|mc_eid|igshid|yclid|_hsenc|_hsmi|ref_src)$/i;

/** Só http(s) é aceito como favorito. `javascript:` e `data:` nunca entram. */
export function isHttpUrl(raw: string): boolean {
  try { const u = new URL(raw); return u.protocol === 'http:' || u.protocol === 'https:'; } catch { return false; }
}

/** Valida e devolve a URL canônica (sem alterar o conteúdo), ou null se for inválida/insegura. */
export function sanitizeUrl(raw: string): string | null {
  const s = (raw ?? '').trim();
  if (!s || !isHttpUrl(s)) return null;
  return new URL(s).toString();
}

/** Domínio em minúsculas, sem `www.`. */
export function getDomain(raw: string): string {
  try { return new URL(raw).hostname.toLowerCase().replace(/^www\./, ''); } catch { return ''; }
}

export interface NormalizeOptions { ignoreProtocol: boolean; ignoreWww: boolean; ignoreHash: boolean; ignoreTrackingParams: boolean }
export const DEFAULT_NORMALIZE: NormalizeOptions = { ignoreProtocol: true, ignoreWww: true, ignoreHash: true, ignoreTrackingParams: true };

/**
 * Chave de comparação. Remove só o que não muda o conteúdo (protocolo, www, fragmento, rastreamento, barra final).
 * Parâmetros que alteram a página (ex.: ?id=3) são preservados e ordenados.
 */
export function normalizeUrl(raw: string, o: NormalizeOptions = DEFAULT_NORMALIZE): string {
  let u: URL;
  try { u = new URL(raw); } catch { return raw.trim().toLowerCase(); }
  const host = (o.ignoreWww ? u.hostname.replace(/^www\./i, '') : u.hostname).toLowerCase();
  const params = [...u.searchParams.entries()].filter(([k]) => !(o.ignoreTrackingParams && TRACKING.test(k)));
  params.sort(([a], [b]) => a.localeCompare(b));
  const qs = params.length ? '?' + params.map(([k, v]) => `${encodeURIComponent(k)}=${encodeURIComponent(v)}`).join('&') : '';
  const path = u.pathname.length > 1 ? u.pathname.replace(/\/+$/, '') : '';
  const proto = o.ignoreProtocol ? '' : u.protocol + '//';
  const port = u.port ? ':' + u.port : '';
  const hash = !o.ignoreHash && u.hash ? u.hash : '';
  return `${proto}${host}${port}${path}${qs}${hash}`;
}

/** Hosts de rede local/privada (bloqueados por padrão em requisições automáticas). */
export function isPrivateHost(raw: string): boolean {
  let h: string;
  try { h = new URL(raw).hostname.toLowerCase(); } catch { return true; }
  if (h === 'localhost' || h.endsWith('.localhost') || h.endsWith('.local') || h.endsWith('.internal')) return true;
  if (h === '[::1]' || h.startsWith('[fc') || h.startsWith('[fd') || h.startsWith('[fe80')) return true;
  const m = h.match(/^(\d+)\.(\d+)\.(\d+)\.(\d+)$/);
  if (!m) return false;
  const [a, b] = [Number(m[1]), Number(m[2])];
  return a === 10 || a === 127 || a === 0 || (a === 169 && b === 254) || (a === 172 && b >= 16 && b <= 31) || (a === 192 && b === 168);
}
