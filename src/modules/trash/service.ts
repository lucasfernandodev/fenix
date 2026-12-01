import { AppError } from '@/core/errors';
import { newId } from '@/core/ids';
import type { Bookmark, Folder, TrashEntry, TrashTree } from '@/core/types';
import { withTx } from '@/database/db';
import { bookmarksRepo, foldersRepo, tagsRepo, trashRepo } from '@/database/repositories';
import type { Ctx } from '../shared-context';

const DAY = 86_400_000;

export class TrashService {
  constructor(private c: Ctx) {}

  async list(): Promise<TrashEntry[]> { return (await trashRepo.all()).sort((a, b) => b.deletedAt - a.deletedAt); }
  count(): Promise<number> { return trashRepo.count(); }

  /** Restaura para a pasta de origem (ou, se ela não existir mais, para `targetFolderId` / primeira pasta de topo). */
  restore(entryId: string, targetFolderId?: string): Promise<{ bookmarks: number; folders: number }> {
    return this.c.engine.exclusive('trash.restore', async () => {
      const entry = await trashRepo.get(String(entryId));
      if (!entry) throw new AppError('NOT_FOUND', 'Item não está mais na lixeira.');
      const [folders, bookmarks, tags] = await withTx(['folders', 'bookmarks', 'tags'], 'readonly', async (tx) => [await foldersRepo.all(tx), await bookmarksRepo.all(tx), await tagsRepo.all(tx)] as const);
      const fById = new Map(folders.map((f) => [f.id, f]));
      const usable = (id?: string | null) => { const f = id ? fById.get(id) : undefined; return f?.chromeFolderId ? f : undefined; };
      const parent = usable(targetFolderId) ?? usable(entry.origin.folderId) ?? folders.filter((f) => f.parentId === null && f.chromeFolderId).sort((a, b) => a.position - b.position)[0];
      if (!parent) throw new AppError('NOT_FOUND', 'Não há pasta de destino para restaurar.');
      const taken = new Set([...folders.map((f) => f.id), ...bookmarks.map((b) => b.id)]);
      const liveTags = new Set(tags.map((t) => t.id));
      const idFor = (id: string) => (taken.has(id) ? newId() : id);
      const putF: Folder[] = [], putB: Bookmark[] = [];
      const now = this.c.now();

      const mkBookmark = async (b: Bookmark, nativeParent: string, internalParent: string) => {
        const node = await this.c.chrome.create({ parentId: nativeParent, title: b.title, url: b.url });
        this.c.engine.guard.expect('created', node.id);
        putB.push({ ...b, id: idFor(b.id), chromeBookmarkId: node.id, folderId: internalParent, tags: b.tags.filter((t) => liveTags.has(t)), updatedAt: now });
      };
      const mkTree = async (t: TrashTree, nativeParent: string, internalParent: string): Promise<void> => {
        const node = await this.c.chrome.create({ parentId: nativeParent, title: t.folder.name });
        this.c.engine.guard.expect('created', node.id);
        const fid = idFor(t.folder.id);
        putF.push({ ...t.folder, id: fid, chromeFolderId: node.id, parentId: internalParent, updatedAt: now });
        for (const b of t.bookmarks) await mkBookmark(b, node.id, fid);
        for (const ch of t.children) await mkTree(ch, node.id, fid);
      };

      if (entry.bookmark) await mkBookmark(entry.bookmark, parent.chromeFolderId as string, parent.id);
      else if (entry.tree) await mkTree(entry.tree, parent.chromeFolderId as string, parent.id);
      else throw new AppError('INVALID', 'O item da lixeira está vazio.');

      await withTx(['folders', 'bookmarks', 'trash'], 'readwrite', async (tx) => {
        for (const f of putF) await foldersRepo.put(tx, f);
        for (const b of putB) await bookmarksRepo.put(tx, b);
        await trashRepo.delete(tx, entry.id);
      });
      await this.c.engine.reconcileNow(); // posições e ordem vêm do Chrome
      this.c.bus.emit('bookmark', 'folder', 'trash');
      return { bookmarks: putB.length, folders: putF.length };
    });
  }

  async purge(ids: string[]): Promise<number> {
    let n = 0;
    await withTx(['trash'], 'readwrite', async (tx) => { for (const id of new Set(ids.map(String))) { if (await trashRepo.get(id, tx)) { await trashRepo.delete(tx, id); n++; } } });
    if (n) this.c.bus.emit('trash');
    return n;
  }

  async empty(): Promise<number> {
    const n = await trashRepo.count();
    await withTx(['trash'], 'readwrite', (tx) => trashRepo.clear(tx));
    if (n) this.c.bus.emit('trash');
    return n;
  }

  /** Esvazia o que passou da retenção. Itens "manter" (exclusões do Chrome com a política keep) nunca saem sozinhos. */
  async autoPurge(): Promise<number> {
    const s = await this.c.settings();
    if (!s.trash.enabled || !s.trash.autoPurge) return 0;
    const limit = this.c.now() - s.trash.retentionDays * DAY;
    const old = (await trashRepo.all()).filter((e) => !e.keep && e.deletedAt < limit).map((e) => e.id);
    return old.length ? this.purge(old) : 0;
  }
}

