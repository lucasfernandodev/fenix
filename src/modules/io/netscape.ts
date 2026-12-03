import { HTML_SCHEMA_VERSION, TAG_COLORS } from '@/core/constants';
import type { Bookmark, Folder, Tag } from '@/core/types';
import { sanitizeUrl } from '@/core/utils/url';
import { cmpVersion, emptyReport, type ImportBookmark, type ImportFolder, type ParsedImport } from './types';

const esc = (s: string): string => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
const ENT: Record<string, string> = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", nbsp: ' ' };
const unesc = (s: string): string => s.replace(/&(#x[0-9a-f]+|#\d+|[a-z]+);/gi, (m, e: string) => {
  if (e[0] === '#') { const n = e[1].toLowerCase() === 'x' ? parseInt(e.slice(2), 16) : parseInt(e.slice(1), 10); return Number.isFinite(n) && n > 0 && n < 0x110000 ? String.fromCodePoint(n) : m; }
  return ENT[e.toLowerCase()] ?? m;
});
/** JSON dentro de comentário HTML: "--" e "<" não podem aparecer crus (só ocorrem dentro de strings, onde - e < são equivalentes). */
const commentJson = (o: unknown): string => JSON.stringify(o).replace(/--/g, '-\\u002d').replace(/</g, '\\u003c');
const secs = (ms: number): number => Math.floor(ms / 1000);

export interface HtmlInput { folders: Folder[]; bookmarks: Bookmark[]; tags: Tag[]; version: string; /** exporta só estas pastas (com subpastas); vazio = tudo */ only?: string[] }

/** HTML Netscape (abre em qualquer navegador). Os metadados do Fenix ficam em comentários, que os navegadores ignoram. */
export function buildNetscapeHtml(i: HtmlInput): string {
  const tagName = new Map(i.tags.filter((t) => !t.system).map((t) => [t.id, t.name]));
  const kids = new Map<string | null, Folder[]>(); for (const f of i.folders) { const l = kids.get(f.parentId) ?? []; l.push(f); kids.set(f.parentId, l); }
  const bms = new Map<string, Bookmark[]>(); for (const b of i.bookmarks) { const l = bms.get(b.folderId) ?? []; l.push(b); bms.set(b.folderId, l); }
  const only = i.only?.length ? new Set(i.only) : null;
  const lines: string[] = [];
  const walk = (f: Folder, depth: number) => {
    const pad = '    '.repeat(depth);
    const bar = f.parentId === null && f.chromeFolderId === '1' ? ' PERSONAL_TOOLBAR_FOLDER="true"' : '';
    const meta: Record<string, unknown> = {}; if (f.parentId === null && f.chromeFolderId) meta.root = f.chromeFolderId; if (f.excluded) meta.excluded = true;
    lines.push(`${pad}<DT><H3 ADD_DATE="${secs(f.createdAt)}" LAST_MODIFIED="${secs(f.updatedAt)}"${bar}>${esc(f.name)}</H3>${Object.keys(meta).length ? `<!--FENIX:${commentJson(meta)}-->` : ''}`);
    lines.push(`${pad}<DL><p>`);
    const items: Array<{ pos: number; run: () => void }> = [];
    for (const c of kids.get(f.id) ?? []) items.push({ pos: c.position, run: () => walk(c, depth + 1) });
    for (const b of bms.get(f.id) ?? []) items.push({ pos: b.position, run: () => {
      const p2 = '    '.repeat(depth + 1); const m: Record<string, unknown> = {};
      const names = b.tags.flatMap((t) => (tagName.has(t) ? [tagName.get(t) as string] : [])); if (names.length) m.tags = names;
      if (b.notes) m.notes = b.notes; if (b.excluded) m.excluded = true;
      lines.push(`${p2}<DT><A HREF="${esc(b.url)}" ADD_DATE="${secs(b.createdAt)}" LAST_MODIFIED="${secs(b.updatedAt)}">${esc(b.title)}</A>${Object.keys(m).length ? `<!--FENIX:${commentJson(m)}-->` : ''}`);
      if (b.description) lines.push(`${p2}<DD>${esc(b.description)}`);
    } });
    items.sort((a, b) => a.pos - b.pos).forEach((x) => x.run());
    lines.push(`${pad}</DL><p>`);
  };
  const roots = (only ? i.folders.filter((f) => only.has(f.id)) : kids.get(null) ?? []).sort((a, b) => a.position - b.position);
  for (const r of roots) walk(r, 1);
  const tags = i.tags.filter((t) => !t.system).map((t) => ({ name: t.name, color: t.color, ...(t.description ? { description: t.description } : {}) }));
  return ['<!DOCTYPE NETSCAPE-Bookmark-file-1>', `<!--FENIX-META:${commentJson({ htmlSchema: HTML_SCHEMA_VERSION, extension: i.version, tags })}-->`,
    '<META HTTP-EQUIV="Content-Type" CONTENT="text/html; charset=UTF-8">', '<TITLE>Bookmarks</TITLE>', '<H1>Bookmarks</H1>', '<DL><p>', ...lines, '</DL><p>', ''].join('\n');
};

const attr = (s: string, name: string): string | undefined => {
  const m = new RegExp(`(?:^|\\s)${name}\\s*=\\s*(?:"([^"]*)"|'([^']*)'|([^\\s>]+))`, 'i').exec(s);
  return m ? unesc(m[1] ?? m[2] ?? m[3] ?? '') : undefined;
};
const dateMs = (v: string | undefined): number | undefined => { const n = v ? Number(v) : NaN; return Number.isFinite(n) && n > 0 ? (n > 1e11 ? n : n * 1000) : undefined; };
const parseMeta = (s: string): Record<string, unknown> | null => { try { const o = JSON.parse(s); return o && typeof o === 'object' && !Array.isArray(o) ? o : null; } catch { return null; } };

/** Lê HTML Netscape (do Fenix ou de qualquer navegador). Nunca executa nada: só varre marcações conhecidas. */
export function parseNetscapeHtml(text: string, currentVersion: string): ParsedImport {
  const report = emptyReport(); const out: ParsedImport = { kind: 'html', folders: [], bookmarks: [], tags: [], report };
  if (!/<DL/i.test(text) || !/<(A|H3)\b/i.test(text)) { report.errors.push('O arquivo não parece ser um HTML de favoritos (formato Netscape).'); return out; }
  const stack: Array<string | null> = [null]; let pending: ImportFolder | null = null;
  let last: { kind: 'folder'; f: ImportFolder } | { kind: 'bookmark'; b: ImportBookmark } | null = null;
  let n = 0; let ord = 0; const tagColors = new Map<string, string>(); let inDd = false; let desc = '';
  const flushDd = () => { if (inDd && last?.kind === 'bookmark') { const d = unesc(desc).trim(); if (d) last.b.description = d.slice(0, 2000); } inDd = false; desc = ''; };
  const re = /<!--([\s\S]*?)-->|<(\/?)([a-zA-Z][a-zA-Z0-9]*)((?:[^>"']|"[^"]*"|'[^']*')*)>|([^<]+)/g;
  let m: RegExpExecArray | null;
  const textUntilClose = (tag: string, from: number): { text: string; end: number } => {
    const close = new RegExp(`</${tag}\\s*>`, 'ig'); close.lastIndex = from; const c = close.exec(text);
    const end = c ? c.index : text.length; return { text: unesc(text.slice(from, end).replace(/<[^>]*>/g, '')).trim(), end: c ? c.index + c[0].length : text.length };
  };
  while ((m = re.exec(text))) {
    if (m[1] !== undefined) {
      const c = m[1].trim();
      if (c.startsWith('FENIX-META:')) {
        const meta = parseMeta(c.slice(11));
        if (meta) {
          const sv = meta.htmlSchema; if (typeof sv === 'number' && sv > HTML_SCHEMA_VERSION) { report.errors.push(`HTML de um esquema mais novo (${sv}) que o suportado (${HTML_SCHEMA_VERSION}).`); return out; }
          if (typeof meta.extension === 'string' && cmpVersion(meta.extension, currentVersion) > 0) { report.partial = true; report.warnings.push(`HTML feito por uma versão mais nova do Fenix (${meta.extension}): só o conhecido será importado.`); }
          for (const t of Array.isArray(meta.tags) ? meta.tags : []) { const o = parseMeta(JSON.stringify(t)); const name = typeof o?.name === 'string' ? o.name.trim().slice(0, 40) : ''; if (name) { const color = typeof o?.color === 'string' && /^#[0-9a-fA-F]{6}$/.test(o.color) ? o.color.toLowerCase() : TAG_COLORS[0]; tagColors.set(name, color); out.tags.push({ name, color, description: typeof o?.description === 'string' ? o.description.slice(0, 500) : undefined }); } }
        }
      } else if (c.startsWith('FENIX:') && last) {
        const meta = parseMeta(c.slice(6));
        if (meta && last.kind === 'bookmark') {
          const tags = (Array.isArray(meta.tags) ? meta.tags : []).filter((t): t is string => typeof t === 'string').map((t) => t.trim().slice(0, 40)).filter(Boolean);
          last.b.tags = [...new Set(tags)]; if (typeof meta.notes === 'string') last.b.notes = meta.notes.slice(0, 20000); if (meta.excluded === true) last.b.excluded = true;
        } else if (meta && last.kind === 'folder') { if (typeof meta.root === 'string' && /^[123]$/.test(meta.root)) last.f.root = meta.root; if (meta.excluded === true) last.f.excluded = true; }
      }
      continue;
    }
    if (m[3]) {
      const closing = m[2] === '/'; const tag = m[3].toUpperCase();
      if (tag === 'DD' && !closing) { flushDd(); inDd = true; continue; }
      flushDd();
      if (tag === 'H3' && !closing) {
        const { text: name, end } = textUntilClose('h3', re.lastIndex); re.lastIndex = end;
        const f: ImportFolder = { key: `h${n++}`, order: ord++, parentKey: stack[stack.length - 1], name: name.slice(0, 500) || 'Sem nome', createdAt: dateMs(attr(m[4], 'add_date')), toolbar: /personal_toolbar_folder\s*=\s*["']?true/i.test(m[4]) || undefined };
        out.folders.push(f); pending = f; last = { kind: 'folder', f };
      } else if (tag === 'DL' && !closing) { stack.push(pending ? pending.key : stack[stack.length - 1]); pending = null; }
      else if (tag === 'DL' && closing) { if (stack.length > 1) stack.pop(); }
      else if (tag === 'A' && !closing) {
        const { text: title, end } = textUntilClose('a', re.lastIndex); re.lastIndex = end;
        const url = sanitizeUrl(attr(m[4], 'href') ?? ''); const fk = stack[stack.length - 1];
        if (!url) { report.dropped++; last = null; continue; }
        if (fk === null) { // favorito solto no topo (sem pasta): vai para uma pasta sintética
          let loose = out.folders.find((f) => f.key === 'loose'); if (!loose) { loose = { key: 'loose', order: -1, parentKey: null, name: 'Importados' }; out.folders.push(loose); }
          const b: ImportBookmark = { order: ord++, folderKey: 'loose', title: title.slice(0, 500) || url, url, tags: [], createdAt: dateMs(attr(m[4], 'add_date')) }; out.bookmarks.push(b); last = { kind: 'bookmark', b }; continue;
        }
        const b: ImportBookmark = { order: ord++, folderKey: fk, title: title.slice(0, 500) || url, url, tags: [], createdAt: dateMs(attr(m[4], 'add_date')) }; out.bookmarks.push(b); last = { kind: 'bookmark', b };
      }
    } else if (m[5] !== undefined && inDd) desc += m[5];
  }
  flushDd();
  if (report.dropped) report.warnings.push(`${report.dropped} endereço(s) inválido(s) ou inseguros foram descartados.`);
  if (!out.bookmarks.length && !out.folders.length) report.errors.push('Nenhum favorito encontrado no arquivo.');
  return out;
}
