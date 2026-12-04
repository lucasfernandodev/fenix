/** Extração de candidatos a miniatura a partir do HTML (puro; sem DOMParser, funciona no service worker). */
export interface Candidate { url: string; kind: 'og' | 'twitter' | 'link' | 'icon' | 'default-icon'; /** ícone pequeno = reserva (conta como FALHA) */ fallback: boolean; size?: number }

/** Remove scripts, estilos e comentários, para que `</head>`/`<body` dentro deles não encerrem a leitura. */
export function stripNoise(html: string): string {
  return html.replace(/<!--[\s\S]*?-->/g, '').replace(/<script\b[\s\S]*?<\/script\s*>/gi, '').replace(/<style\b[\s\S]*?<\/style\s*>/gi, '');
}
export function headOf(html: string): string {
  const clean = stripNoise(html);
  const m = /<\/head\s*>|<body[\s>]/i.exec(clean);
  return m ? clean.slice(0, m.index) : clean;
}
function attrs(tag: string): Record<string, string> {
  const out: Record<string, string> = {}; const re = /([a-zA-Z_:][-a-zA-Z0-9_:.]*)\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s"'>]+))/g; let m: RegExpExecArray | null;
  while ((m = re.exec(tag))) out[m[1].toLowerCase()] = (m[2] ?? m[3] ?? m[4] ?? '').replace(/&amp;/g, '&').replace(/&quot;/g, '"').replace(/&#39;/g, "'");
  return out;
}
const abs = (u: string, base: string): string | null => { try { const r = new URL(u.trim(), base); return /^https?:$/.test(r.protocol) ? r.href : null; } catch { return null; } };

export function imageCandidates(html: string, pageUrl: string): Candidate[] {
  const head = headOf(html); const out: Candidate[] = [];
  const add = (u: string | undefined, kind: Candidate['kind'], fallback: boolean, size?: number) => { if (!u) return; const a = abs(u, pageUrl); if (a && !out.some((c) => c.url === a)) out.push({ url: a, kind, fallback, size }); };
  const metas: Array<Record<string, string>> = []; const links: Array<Record<string, string>> = [];
  for (const m of head.matchAll(/<meta\b[^>]*>/gi)) metas.push(attrs(m[0]));
  for (const m of head.matchAll(/<link\b[^>]*>/gi)) links.push(attrs(m[0]));
  const meta = (names: string[]) => metas.filter((a) => names.includes((a.property ?? a.name ?? '').toLowerCase())).map((a) => a.content);
  meta(['og:image', 'og:image:secure_url', 'og:image:url']).forEach((u) => add(u, 'og', false));
  meta(['twitter:image', 'twitter:image:src']).forEach((u) => add(u, 'twitter', false));
  links.filter((a) => (a.rel ?? '').toLowerCase().split(/\s+/).includes('image_src')).forEach((a) => add(a.href, 'link', false));
  const icons = links.filter((a) => /(^|\s)(apple-touch-icon(-precomposed)?|icon|shortcut)(\s|$)/i.test(a.rel ?? '') && a.href).map((a) => ({ href: a.href, size: Number((a.sizes ?? '').split(/[x ]/)[0]) || 0 })).sort((a, b) => b.size - a.size);
  icons.forEach((i) => add(i.href, 'icon', true, i.size));
  add('/apple-touch-icon.png', 'default-icon', true); add('/favicon.ico', 'default-icon', true);
  return out;
}

/** Miniatura oficial de vídeo do YouTube (não precisa abrir a página). */
export function youtubeThumb(url: string): string | null {
  try {
    const u = new URL(url); const h = u.hostname.replace(/^www\.|^m\./, '');
    let id: string | null = null;
    if (h === 'youtu.be') id = u.pathname.slice(1).split('/')[0];
    else if (h === 'youtube.com' || h === 'music.youtube.com') id = u.pathname === '/watch' ? u.searchParams.get('v') : /^\/(shorts|embed|live)\//.test(u.pathname) ? u.pathname.split('/')[2] : null;
    return id && /^[\w-]{6,15}$/.test(id) ? `https://i.ytimg.com/vi/${id}/hqdefault.jpg` : null;
  } catch { return null; }
}
