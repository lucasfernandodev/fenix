import { newId } from '@/core/ids';
import { getDomain, sanitizeUrl } from '@/core/utils/url';
import type { Bookmark, Folder, TrashEntry, TrashTree } from '@/core/types';
import type { NativeNode } from '@/integrations/chrome-bookmarks/adapter';

export interface ReconcilePlan {
  putFolders: Folder[];
  putBookmarks: Bookmark[];
  /** Registros internos cujo par nativo não existe mais. */
  removedFolderIds: string[];
  removedBookmarkIds: string[];
  stats: { created: number; updated: number; removed: number; skippedInvalid: number };
}

/**
 * Compara a árvore nativa com o estado interno e devolve SÓ o que precisa mudar (função pura).
 * Idempotente: aplicar duas vezes dá o mesmo resultado; sem diferenças, o plano é vazio.
 * Metadados (tags, notas, descrição, excluded…) nunca são tocados: só título, URL, pasta e posição vêm do Chrome.
 */
export function planReconcile(roots: NativeNode[], folders: Folder[], bookmarks: Bookmark[], now: number): ReconcilePlan {
  const plan: ReconcilePlan = { putFolders: [], putBookmarks: [], removedFolderIds: [], removedBookmarkIds: [], stats: { created: 0, updated: 0, removed: 0, skippedInvalid: 0 } };
  const fByNative = new Map(folders.filter((f) => f.chromeFolderId).map((f) => [f.chromeFolderId as string, f]));
  const bByNative = new Map(bookmarks.filter((b) => b.chromeBookmarkId).map((b) => [b.chromeBookmarkId as string, b]));
  const seenF = new Set<string>(), seenB = new Set<string>();

  const walk = (node: NativeNode, parentInternal: string | null, position: number): void => {
    if (node.url !== undefined) {
      seenB.add(node.id);
      const url = sanitizeUrl(node.url);
      const cur = bByNative.get(node.id);
      if (!url || parentInternal === null) { plan.stats.skippedInvalid++; return; }
      if (!cur) {
        plan.putBookmarks.push({ id: newId(), chromeBookmarkId: node.id, title: node.title || url, url, domain: getDomain(url), folderId: parentInternal, tags: [], createdAt: node.dateAdded ?? now, updatedAt: now, position, metadata: {} });
        plan.stats.created++;
      } else if (cur.title !== (node.title || url) || cur.url !== url || cur.folderId !== parentInternal || cur.position !== position) {
        plan.putBookmarks.push({ ...cur, title: node.title || url, url, domain: getDomain(url), folderId: parentInternal, position, updatedAt: now, status: cur.url !== url ? 'not verify' : cur.status });
        plan.stats.updated++;
      }
      return;
    }
    seenF.add(node.id);
    let cur = fByNative.get(node.id);
    const name = node.title || '(sem nome)';
    if (!cur) {
      cur = { id: newId(), chromeFolderId: node.id, name, parentId: parentInternal, position, createdAt: node.dateAdded ?? now, updatedAt: now, metadata: {} };
      fByNative.set(node.id, cur); plan.putFolders.push(cur); plan.stats.created++;
    } else if (cur.name !== name || cur.parentId !== parentInternal || cur.position !== position) {
      cur = { ...cur, name, parentId: parentInternal, position, updatedAt: now };
      fByNative.set(node.id, cur); plan.putFolders.push(cur); plan.stats.updated++;
    }
    let i = 0;
    for (const c of node.children ?? []) walk(c, cur.id, i++);
  };
  // A raiz nativa (id "0") não vira pasta: suas filhas (Barra, Outros, Móveis) são as pastas de topo.
  for (const root of roots) { let i = 0; for (const c of root.children ?? [root]) walk(c, null, i++); }

  for (const f of folders) if (f.chromeFolderId && !seenF.has(f.chromeFolderId)) plan.removedFolderIds.push(f.id);
  for (const b of bookmarks) if (b.chromeBookmarkId && !seenB.has(b.chromeBookmarkId)) plan.removedBookmarkIds.push(b.id);
  plan.stats.removed = plan.removedFolderIds.length + plan.removedBookmarkIds.length;
  return plan;
}

export interface TrashBuild { entries: TrashEntry[]; deleteFolderIds: string[]; deleteBookmarkIds: string[] }

/**
 * Monta as entradas da lixeira para um conjunto removido. Uma pasta removida vira UMA entrada com a subárvore inteira
 * (inclusive descendentes que o Chrome não listou: nunca presumir eventos individuais).
 */
export function buildTrash(folderIds: string[], bookmarkIds: string[], folders: Folder[], bookmarks: Bookmark[], o: { source: 'extension' | 'chrome'; keep?: boolean; now: number }): TrashBuild {
  const fById = new Map(folders.map((f) => [f.id, f]));
  const kids = new Map<string | null, Folder[]>();
  for (const f of folders) { const a = kids.get(f.parentId) ?? []; a.push(f); kids.set(f.parentId, a); }
  const bBy = new Map<string, Bookmark[]>();
  for (const b of bookmarks) { const a = bBy.get(b.folderId) ?? []; a.push(b); bBy.set(b.folderId, a); }
  const bById = new Map(bookmarks.map((b) => [b.id, b]));

  const pathOf = (folderId: string | null): string[] => { const p: string[] = []; let cur = folderId ? fById.get(folderId) : undefined; while (cur) { p.unshift(cur.name); cur = cur.parentId ? fById.get(cur.parentId) : undefined; } return p; };
  const tree = (f: Folder, acc: { f: string[]; b: string[] }): TrashTree => {
    acc.f.push(f.id);
    const bs = (bBy.get(f.id) ?? []).sort((a, b) => a.position - b.position);
    bs.forEach((b) => acc.b.push(b.id));
    return { folder: f, bookmarks: bs, children: (kids.get(f.id) ?? []).sort((a, b) => a.position - b.position).map((c) => tree(c, acc)) };
  };

  const want = new Set(folderIds);
  const tops = folderIds.map((id) => fById.get(id)).filter((f): f is Folder => !!f).filter((f) => { let p = f.parentId; while (p) { if (want.has(p)) return false; p = fById.get(p)?.parentId ?? null; } return true; });
  const out: TrashBuild = { entries: [], deleteFolderIds: [], deleteBookmarkIds: [] };
  const acc = { f: [] as string[], b: [] as string[] };
  for (const f of tops) {
    out.entries.push({ id: newId(), kind: 'folder', label: f.name, deletedAt: o.now, source: o.source, keep: o.keep, origin: { folderId: f.parentId, path: pathOf(f.parentId) }, tree: tree(f, acc) });
  }
  out.deleteFolderIds = acc.f; out.deleteBookmarkIds = [...acc.b];
  const inTrees = new Set(acc.b);
  for (const id of bookmarkIds) {
    const b = bById.get(id);
    if (!b || inTrees.has(id)) continue;
    out.entries.push({ id: newId(), kind: 'bookmark', label: b.title, deletedAt: o.now, source: o.source, keep: o.keep, origin: { folderId: b.folderId, path: pathOf(b.folderId) }, bookmark: b });
    out.deleteBookmarkIds.push(id);
  }
  return out;
}
