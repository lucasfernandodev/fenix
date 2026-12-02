/**
 * Sintaxe de busca (função pura, extensível por registro de filtros).
 *   termos soltos (E)            react hooks
 *   "frase exata"                "react hooks"
 *   tag:x  pasta:x|folder:x  dominio:x|domain:x  recente:7|7d|2w|1m|hoje   (valores com espaço entre aspas)
 *   :h termos  → histórico do Chrome      :g termos → Google      :d termos → DuckDuckGo
 */
export const fold = (s: string): string => s.toLowerCase().normalize('NFD').replace(/\p{M}/gu, '');

export type FilterName = 'tag' | 'folder' | 'domain' | 'recent';
export interface FilterDef { name: FilterName; aliases: string[]; help: string; example: string }
export const FILTERS: readonly FilterDef[] = [
  { name: 'tag', aliases: ['tag'], help: 'Favoritos com a tag (use várias para exigir todas).', example: 'tag:programacao' },
  { name: 'folder', aliases: ['pasta', 'folder'], help: 'Favoritos dentro da pasta (inclui subpastas).', example: 'pasta:"Leitura rápida"' },
  { name: 'domain', aliases: ['dominio', 'domain'], help: 'Favoritos do domínio (e subdomínios).', example: 'dominio:github.com' },
  { name: 'recent', aliases: ['recente', 'recent'], help: 'Adicionados nos últimos N dias (7, 7d, 2w, 1m, 1y ou "hoje").', example: 'recente:7d' },
];
const ALIAS = new Map<string, FilterName>(FILTERS.flatMap((f) => f.aliases.map((a) => [a, f.name] as const)));

export type Prefix = 'h' | 'g' | 'd';
export interface ParsedQuery {
  prefix: Prefix | null;
  /** Texto depois do prefixo. */
  rest: string;
  terms: string[];
  filters: { tag: string[]; folder: string[]; domain: string[]; recentDays: number | null };
  warnings: string[];
  empty: boolean;
}

/** Quebra em tokens respeitando aspas: `a "b c" tag:"x y"` → [a, b c, tag:x y] (marcando se vinha entre aspas). */
function tokenize(text: string): Array<{ text: string; quoted: boolean }> {
  const out: Array<{ text: string; quoted: boolean }> = [];
  let i = 0;
  while (i < text.length) {
    if (/\s/.test(text[i])) { i++; continue; }
    let buf = ''; let quoted = false;
    while (i < text.length && !/\s/.test(text[i])) {
      if (text[i] === '"') {
        quoted = true; i++;
        while (i < text.length && text[i] !== '"') buf += text[i++];
        i++; // aspa de fechamento (ou fim do texto)
      } else buf += text[i++];
    }
    if (buf) out.push({ text: buf, quoted });
  }
  return out;
}

export function parseRecent(v: string): number | null {
  const s = fold(v.trim());
  if (s === 'hoje' || s === 'today') return 1;
  const m = /^(\d{1,4})([dwmy]?)$/.exec(s);
  if (!m) return null;
  const n = Number(m[1]); if (n < 1) return null;
  return n * ({ '': 1, d: 1, w: 7, m: 30, y: 365 } as Record<string, number>)[m[2]];
}

export function parseQuery(input: string): ParsedQuery {
  const text = String(input ?? '').slice(0, 500);
  const pm = /^\s*:([hgd])(?:\s+(.*))?$/is.exec(text);
  const base: ParsedQuery = { prefix: null, rest: text.trim(), terms: [], filters: { tag: [], folder: [], domain: [], recentDays: null }, warnings: [], empty: true };
  if (pm) return { ...base, prefix: pm[1].toLowerCase() as Prefix, rest: (pm[2] ?? '').trim(), empty: !(pm[2] ?? '').trim() };
  for (const tk of tokenize(text)) {
    const m = !tk.quoted || tk.text.includes(':') ? /^([\p{L}]+):(.+)$/u.exec(tk.text) : null;
    const name = m ? ALIAS.get(fold(m[1])) : undefined;
    if (m && name) {
      const value = m[2].trim();
      if (name === 'recent') { const d = parseRecent(value); if (d === null) base.warnings.push(`“${value}” não é um período válido (use 7, 7d, 2w, 1m, 1y ou hoje).`); else base.filters.recentDays = d; }
      else if (name === 'tag') base.filters.tag.push(fold(value));
      else if (name === 'folder') base.filters.folder.push(fold(value));
      else base.filters.domain.push(fold(value).replace(/^www\./, ''));
    } else base.terms.push(fold(tk.text));
  }
  base.empty = !base.terms.length && !base.filters.tag.length && !base.filters.folder.length && !base.filters.domain.length && base.filters.recentDays === null;
  return base;
}
