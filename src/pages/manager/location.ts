import type { Bookmark, FolderNode, ItemRef, Tag } from '@/core/types';

export type LocKind = 'folder' | 'tag' | 'search';
export interface Loc { kind: LocKind; ref: string | null }
export interface PaneState { tabs: Loc[]; active: number }

export function findNode(nodes: FolderNode[], id: string | null | undefined): FolderNode | undefined {
  if (!id) return undefined;
  for (const n of nodes) { if (n.id === id) return n; const c = findNode(n.children, id); if (c) return c; }
  return undefined;
}
export function pathTo(nodes: FolderNode[], id: string): FolderNode[] {
  const walk = (list: FolderNode[], trail: FolderNode[]): FolderNode[] | null => {
    for (const n of list) { const t = [...trail, n]; if (n.id === id) return t; const r = walk(n.children, t); if (r) return r; }
    return null;
  };
  return walk(nodes, []) ?? [];
}
/** Ajusta um local salvo à realidade atual: pasta/tag apagadas voltam para a primeira pasta de topo. */
export function resolveLoc(loc: Loc, tree: FolderNode[], tags: Tag[]): Loc {
  if (loc.kind === 'tag' && tags.some((t) => t.id === loc.ref)) return loc;
  if (loc.kind === 'search') return loc;
  if (loc.kind === 'folder' && findNode(tree, loc.ref)) return loc;
  return { kind: 'folder', ref: tree[0]?.id ?? null };
}
export function locLabel(loc: Loc, tree: FolderNode[], tags: Tag[]): string {
  if (loc.kind === 'tag') return `# ${tags.find((t) => t.id === loc.ref)?.name ?? 'tag'}`;
  if (loc.kind === 'search') return `Busca: ${loc.ref}`;
  return findNode(tree, loc.ref)?.name ?? 'Pasta';
}

export type Entry = { kind: 'folder'; node: FolderNode; position: number } | { kind: 'bookmark'; bm: Bookmark; position: number };
export const keyOf = (e: Entry): string => (e.kind === 'folder' ? `folder:${e.node.id}` : `bookmark:${e.bm.id}`);
export const refOf = (e: Entry): ItemRef => (e.kind === 'folder' ? { kind: 'folder', id: e.node.id } : { kind: 'bookmark', id: e.bm.id });
export const titleOf = (e: Entry): string => (e.kind === 'folder' ? e.node.name : e.bm.title);

export function descendantIdsOf(node: FolderNode, out = new Set<string>()): Set<string> { out.add(node.id); node.children.forEach((c) => descendantIdsOf(c, out)); return out; }

/** Pasta (nó) + favoritos da pasta, na ordem nativa do Chrome (posição compartilhada). */
export function folderEntries(node: FolderNode, bookmarks: Bookmark[]): Entry[] {
  return [
    ...node.children.map((n): Entry => ({ kind: 'folder', node: n, position: n.position })),
    ...bookmarks.map((b): Entry => ({ kind: 'bookmark', bm: b, position: b.position })),
  ].sort((a, b) => a.position - b.position);
}

export type FolderSort = 'default' | 'recent' | 'oldest' | 'alpha' | 'count';
/** Só a ordem de exibição da árvore lateral (ui.folderSort); a ordem real no Chrome não muda. */
export function sortTree(nodes: FolderNode[], by: FolderSort): FolderNode[] {
  if (by === 'default') return nodes;
  const cmp: Record<Exclude<FolderSort, 'default'>, (a: FolderNode, b: FolderNode) => number> = {
    recent: (a, b) => b.updatedAt - a.updatedAt,
    oldest: (a, b) => a.createdAt - b.createdAt,
    alpha: (a, b) => a.name.localeCompare(b.name, 'pt', { sensitivity: 'base', numeric: true }),
    count: (a, b) => b.totalCount - a.totalCount,
  };
  return [...nodes].sort(cmp[by]).map((n) => (n.children.length ? { ...n, children: sortTree(n.children, by) } : n));
}

