import type { Bookmark } from '@/core/types';
import { getDomain, normalizeUrl, type NormalizeOptions } from '@/core/utils/url';

export type Criterion = 'identical' | 'normalized' | 'domain' | 'similar';
export interface DupGroup { id: string; criterion: Criterion; key: string; /** só em "similar": menor semelhança entre os pares do grupo, em % */ similarity?: number; bookmarks: Bookmark[] }
export type GroupSort = 'most' | 'least' | 'title' | 'domain';

/** Coeficiente de Dice sobre bigramas (0–100). Barato e estável para endereços curtos. */
export function similarity(a: string, b: string): number {
  if (a === b) return 100;
  if (a.length < 2 || b.length < 2) return 0;
  const grams = (s: string) => { const m = new Map<string, number>(); for (let i = 0; i < s.length - 1; i++) { const g = s.slice(i, i + 2); m.set(g, (m.get(g) ?? 0) + 1); } return m; };
  const A = grams(a), B = grams(b); let hit = 0;
  for (const [g, n] of A) hit += Math.min(n, B.get(g) ?? 0);
  return Math.round((2 * hit * 100) / (a.length - 1 + b.length - 1));
}
const pathPart = (url: string, o: NormalizeOptions): string => { const n = normalizeUrl(url, o); const i = n.indexOf('/'); const q = n.indexOf('?'); const cut = i >= 0 ? i : q >= 0 ? q : n.length; return n.slice(cut); };

const MAX_SIMILAR_DOMAIN = 800;

export function findDuplicates(bookmarks: readonly Bookmark[], criterion: Criterion, o: NormalizeOptions, threshold = 80): DupGroup[] {
  const groups: DupGroup[] = [];
  const bucket = (keyOf: (b: Bookmark) => string) => { const m = new Map<string, Bookmark[]>(); for (const b of bookmarks) { const k = keyOf(b); if (!k) continue; const l = m.get(k) ?? []; l.push(b); m.set(k, l); } return m; };
  if (criterion !== 'similar') {
    const keyOf = criterion === 'identical' ? (b: Bookmark) => b.url : criterion === 'normalized' ? (b: Bookmark) => normalizeUrl(b.url, o) : (b: Bookmark) => b.domain || getDomain(b.url);
    for (const [key, list] of bucket(keyOf)) if (list.length > 1) groups.push({ id: `${criterion}:${key}`, criterion, key, bookmarks: list });
    return groups;
  }
  // similar: agrupa por domínio e une (union-find) pares com semelhança >= limite; exclui os que já são iguais pela normalização (esses são "normalizados")
  const t = Math.min(100, Math.max(1, Math.round(threshold)));
  for (const [domain, list] of bucket((b) => b.domain || getDomain(b.url))) {
    if (list.length < 2 || list.length > MAX_SIMILAR_DOMAIN) continue;
    const parent = list.map((_, i) => i); const find = (i: number): number => (parent[i] === i ? i : (parent[i] = find(parent[i])));
    const paths = list.map((b) => pathPart(b.url, o)); const low = new Map<number, number>();
    for (let i = 0; i < list.length; i++) for (let j = i + 1; j < list.length; j++) {
      const s = paths[i] === paths[j] && !paths[i] ? 100 : similarity(paths[i], paths[j]);
      if (s >= t) { const a = find(i), b = find(j); if (a !== b) parent[a] = b; low.set(i, Math.min(low.get(i) ?? 100, s)); low.set(j, Math.min(low.get(j) ?? 100, s)); }
    }
    const comp = new Map<number, number[]>(); list.forEach((_, i) => { const r = find(i); const l = comp.get(r) ?? []; l.push(i); comp.set(r, l); });
    for (const idx of comp.values()) {
      if (idx.length < 2) continue;
      let min = 100; for (const i of idx) for (const j of idx) if (i < j) min = Math.min(min, similarity(paths[i], paths[j]));
      groups.push({ id: `similar:${domain}:${list[idx[0]].id}`, criterion: 'similar', key: domain, similarity: min, bookmarks: idx.map((i) => list[i]) });
    }
  }
  return groups;
}

export function sortGroups(groups: DupGroup[], by: GroupSort): DupGroup[] {
  const title = (g: DupGroup) => g.bookmarks[0]?.title ?? '';
  const c = (a: string, b: string) => a.localeCompare(b, 'pt-BR');
  return [...groups].sort((a, b) => by === 'most' ? b.bookmarks.length - a.bookmarks.length || c(a.key, b.key) : by === 'least' ? a.bookmarks.length - b.bookmarks.length || c(a.key, b.key) : by === 'title' ? c(title(a), title(b)) : c(a.key, b.key));
}

export type CompareMode = 'equivalent' | 'identical' | 'samePage';
export interface Comparison { onlyA: Bookmark[]; onlyB: Bookmark[]; both: Array<{ a: Bookmark[]; b: Bookmark[] }> }
/** "Mesma página": host + caminho, ignorando parâmetros e fragmento. */
const samePageKey = (url: string): string => { try { const u = new URL(url); return u.hostname.replace(/^www\./i, '').toLowerCase() + (u.pathname.length > 1 ? u.pathname.replace(/\/+$/, '') : ''); } catch { return url; } };

export function compareSets(a: readonly Bookmark[], b: readonly Bookmark[], mode: CompareMode, o: NormalizeOptions): Comparison {
  const keyOf = mode === 'identical' ? (x: Bookmark) => x.url : mode === 'samePage' ? (x: Bookmark) => samePageKey(x.url) : (x: Bookmark) => normalizeUrl(x.url, o);
  const index = (list: readonly Bookmark[]) => { const m = new Map<string, Bookmark[]>(); for (const x of list) { const k = keyOf(x); const l = m.get(k) ?? []; l.push(x); m.set(k, l); } return m; };
  const A = index(a), B = index(b); const out: Comparison = { onlyA: [], onlyB: [], both: [] };
  for (const [k, l] of A) { const other = B.get(k); if (other) out.both.push({ a: l, b: other }); else out.onlyA.push(...l); }
  for (const [k, l] of B) if (!A.has(k)) out.onlyB.push(...l);
  return out;
}

/** Junta os metadados dos duplicados no que fica. NADA é descartado em silêncio: descrições e anotações diferentes viram anotação. */
export function mergeMetadata(keeper: Bookmark, others: readonly Bookmark[]): Pick<Bookmark, 'tags' | 'description' | 'notes' | 'createdAt' | 'excluded'> {
  const tags = [...new Set([...keeper.tags, ...others.flatMap((o) => o.tags)])];
  let description = keeper.description || others.find((o) => o.description)?.description;
  const extra: string[] = [];
  const notes = [keeper.notes ?? ''].filter(Boolean);
  for (const o of others) {
    if (o.description && o.description !== description) extra.push(`Descrição de “${o.title}”: ${o.description}`);
    if (o.notes && !notes.includes(o.notes) && !extra.includes(o.notes)) extra.push(o.notes);
  }
  const merged = [...notes, ...extra].join('\n\n') || undefined;
  void description;
  description = description || undefined;
  return { tags, description, notes: merged ? merged.slice(0, 20000) : undefined, createdAt: Math.min(keeper.createdAt, ...others.map((o) => o.createdAt)), excluded: keeper.excluded || others.some((o) => o.excluded) || undefined };
}

/** Cópias de um grupo do favorito mais recente para o mais antigo (empate: id, para a ordem ser estável). */
export const newestFirst = (bms: Bookmark[]): Bookmark[] => [...bms].sort((a, b) => b.createdAt - a.createdAt || a.id.localeCompare(b.id));
