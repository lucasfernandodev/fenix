import { AppError } from '@/core/errors';
import type { Bookmark, Folder, FolderNode } from '@/core/types';
import { req, withTx } from '@/database/db';
import { bookmarksRepo, foldersRepo } from '@/database/repositories';
import { buildTrash } from '@/modules/sync/plan';
import type { Ctx } from '../shared-context';

export function buildTree(folders: Folder[], bookmarks: Bookmark[]): FolderNode[] {
  const counts = new Map<string, number>();
  for (const b of bookmarks) counts.set(b.folderId, (counts.get(b.folderId) ?? 0) + 1);
  const nodes = new Map<string, FolderNode>(folders.map((f) => [f.id, { ...f, bookmarkCount: counts.get(f.id) ?? 0, totalCount: 0, children: [] }]));
  const roots: FolderNode[] = [];
  for (const n of nodes.values()) {
    const parent = n.parentId ? nodes.get(n.parentId) : undefined;
    (parent ? parent.children : roots).push(n);
  }
  const sort = (xs: FolderNode[]): void => { xs.sort((a, b) => a.position - b.position); xs.forEach((x) => { sort(x.children); x.totalCount = x.bookmarkCount + x.children.reduce((n, c) => n + c.totalCount, 0); }); };
  sort(roots);
  return roots;
}

const cleanName = (n: unknown): string => {
  const s = typeof n === 'string' ? n.trim().slice(0, 200) : '';
  if (!s) throw new AppError('INVALID', 'Dê um nome à pasta.');
  return s;
};

export class FolderService {
  constructor(private c: Ctx) {}

  async tree(): Promise<FolderNode[]> {
    const [folders, bookmarks] = await Promise.all([foldersRepo.all(), bookmarksRepo.all()]);
    return buildTree(folders, bookmarks);
  }
  list(): Promise<Folder[]> { return foldersRepo.all(); }

  private async get(id: string): Promise<Folder> {
    const f = await foldersRepo.get(String(id));
    if (!f?.chromeFolderId) throw new AppError('NOT_FOUND', 'Pasta não encontrada.');
    return f;
  }
  /** As pastas de topo do Chrome (barra, outros, móveis) são fixas. */
  private notRoot(f: Folder, what: string): void { if (f.parentId === null) throw new AppError('INVALID', `Não é possível ${what} uma pasta de topo do Chrome.`); }

  create(name: string, parentId: string, excluded = false): Promise<Folder> {
    return this.c.engine.exclusive('folders.create', async () => {
      const parent = await this.get(parentId);
      const node = await this.c.chrome.create({ parentId: parent.chromeFolderId as string, title: cleanName(name) });
      this.c.engine.guard.expect('created', node.id);
      await this.c.engine.reconcileNow();
      const [rec] = await foldersRepo.byIndex('chromeFolderId', node.id);
      if (!rec) throw new AppError('INTERNAL', 'A pasta foi criada no Chrome mas não foi encontrada no banco.');
      if (excluded) { rec.excluded = true; await withTx(['folders'], 'readwrite', (tx) => foldersRepo.put(tx, rec)); }
      this.c.bus.emit('folder');
      return rec;
    });
  }

  rename(id: string, name: string): Promise<Folder> {
    return this.c.engine.exclusive('folders.rename', async () => {
      const f = await this.get(id); this.notRoot(f, 'renomear');
      const title = cleanName(name);
      if (title !== f.name) { await this.c.chrome.update(f.chromeFolderId as string, { title }); this.c.engine.guard.expect('changed', f.chromeFolderId as string); }
      await this.c.engine.reconcileNow();
      return (await foldersRepo.get(f.id)) as Folder;
    });
  }

  /** Mover para dentro de outra pasta. Mover para dentro de si mesma ou de um descendente é recusado (ciclo). */
  move(id: string, parentId: string, index?: number): Promise<{ from: { parentId: string | null; position: number } }> {
    return this.c.engine.exclusive('folders.move', async () => {
      const f = await this.get(id); this.notRoot(f, 'mover');
      const dest = await this.get(parentId);
      const all = await foldersRepo.all();
      const byId = new Map(all.map((x) => [x.id, x]));
      for (let p: Folder | undefined = dest; p; p = p.parentId ? byId.get(p.parentId) : undefined) {
        if (p.id === f.id) throw new AppError('INVALID', 'Uma pasta não pode ser movida para dentro dela mesma.');
      }
      const from = { parentId: f.parentId, position: f.position };
      if (f.parentId === dest.id && index === undefined) return { from };
      await this.c.chrome.move(f.chromeFolderId as string, { parentId: dest.chromeFolderId as string, ...(typeof index === 'number' && index >= 0 ? { index: Math.floor(index) } : {}) });
      this.c.engine.guard.expect('moved', f.chromeFolderId as string);
      await this.c.engine.reconcileNow();
      return { from };
    });
  }

  /** Exclui a pasta com TODA a subárvore para a lixeira. */
  delete(id: string): Promise<{ entryId: string | null; bookmarks: number; folders: number }> {
    return this.c.engine.exclusive('folders.delete', () => this.deleteNow(id));
  }

  /** Igual a `delete`, mas SEM entrar na fila: só para quem já está dentro de `engine.exclusive`. `forceTrash` guarda na lixeira mesmo com ela desligada. */
  async deleteNow(id: string, forceTrash = false): Promise<{ entryId: string | null; bookmarks: number; folders: number }> {
    {
      const f = await this.get(id); this.notRoot(f, 'excluir');
      const s = await this.c.settings();
      const [folders, bookmarks] = await withTx(['folders', 'bookmarks'], 'readonly', async (tx) => [await foldersRepo.all(tx), await bookmarksRepo.all(tx)] as const);
      const built = buildTrash([f.id], [], folders, bookmarks, { source: 'extension', now: this.c.now() });
      await this.c.chrome.removeTree(f.chromeFolderId as string);
      this.c.engine.guard.expect('removed', f.chromeFolderId as string);
      await withTx(['folders', 'bookmarks', 'trash'], 'readwrite', async (tx) => {
        if (s.trash.enabled || forceTrash) for (const e of built.entries) await req(tx.objectStore('trash').put(e));
        for (const b of built.deleteBookmarkIds) await bookmarksRepo.delete(tx, b);
        for (const x of built.deleteFolderIds) await foldersRepo.delete(tx, x);
      });
      this.c.bus.emit('bookmark', 'folder', 'trash');
      return { entryId: s.trash.enabled || forceTrash ? built.entries[0]?.id ?? null : null, bookmarks: built.deleteBookmarkIds.length, folders: built.deleteFolderIds.length };
    }
  }

  /** Propriedade "não verificar automaticamente" (vale para os descendentes). */
  async setExcluded(id: string, value: boolean): Promise<void> {
    const f = await foldersRepo.get(String(id));
    if (!f) throw new AppError('NOT_FOUND', 'Pasta não encontrada.');
    await withTx(['folders'], 'readwrite', (tx) => foldersRepo.put(tx, { ...f, excluded: value ? true : undefined, updatedAt: this.c.now() }));
    this.c.bus.emit('folder');
  }
}
