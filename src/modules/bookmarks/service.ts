import { AppError } from '@/core/errors';
import type { Bookmark, Folder } from '@/core/types';
import { getDomain, sanitizeUrl } from '@/core/utils/url';
import { req, withTx } from '@/database/db';
import { bookmarksRepo, foldersRepo, tagsRepo } from '@/database/repositories';
import { buildTrash } from '@/modules/sync/plan';
import type { Ctx } from '../shared-context';

export interface BookmarkInput { title?: string; url: string; folderId: string; tags?: string[]; description?: string; notes?: string; excluded?: boolean }
export interface BookmarkPatch { title?: string; url?: string; tags?: string[]; description?: string; notes?: string; excluded?: boolean }
export interface MoveResult { moved: Array<{ id: string; from: { folderId: string; position: number } }> }

const clip = (s: unknown, max: number): string | undefined => (typeof s === 'string' ? s.slice(0, max) : undefined);

export class BookmarkService {
  constructor(private c: Ctx) {}

  async get(id: string): Promise<Bookmark> {
    const b = await bookmarksRepo.get(String(id));
    if (!b) throw new AppError('NOT_FOUND', 'Favorito não encontrado.');
    return b;
  }
  async inFolder(folderId: string): Promise<Bookmark[]> { return (await bookmarksRepo.byIndex('folderId', folderId)).sort((a, b) => a.position - b.position); }
  /** Busca simples para painéis (por tag e/ou texto em título, endereço, domínio, descrição). A busca completa vem na F3. */
  async find(filter: { tagId?: string; query?: string; limit?: number }): Promise<Bookmark[]> {
    const limit = Math.min(Math.max(Number(filter.limit) || 500, 1), 2000);
    let list = typeof filter.tagId === 'string' ? await bookmarksRepo.byIndex('tags', filter.tagId) : await bookmarksRepo.all();
    const q = typeof filter.query === 'string' ? filter.query.trim().toLowerCase() : '';
    if (q) list = list.filter((b) => [b.title, b.url, b.domain, b.description ?? ''].some((x) => x.toLowerCase().includes(q)));
    return list.sort((a, b) => a.title.localeCompare(b.title, 'pt-BR')).slice(0, limit);
  }
  count(): Promise<number> { return bookmarksRepo.count(); }

  private async folder(id: string): Promise<Folder> {
    const f = await foldersRepo.get(String(id));
    if (!f?.chromeFolderId) throw new AppError('NOT_FOUND', 'Pasta não encontrada.');
    return f;
  }
  private async validTags(ids: unknown): Promise<string[]> {
    if (!Array.isArray(ids)) return [];
    const all = new Set((await tagsRepo.all()).map((t) => t.id));
    return [...new Set(ids.filter((x): x is string => typeof x === 'string' && all.has(x)))];
  }

  create(input: BookmarkInput): Promise<Bookmark> {
    return this.c.engine.exclusive('bookmarks.create', async () => {
      const url = sanitizeUrl(input.url);
      if (!url) throw new AppError('INVALID', 'Endereço inválido: use http:// ou https://.');
      const folder = await this.folder(input.folderId);
      const title = clip(input.title, 500)?.trim() || url;
      const node = await this.c.chrome.create({ parentId: folder.chromeFolderId as string, title, url });
      this.c.engine.guard.expect('created', node.id);
      await this.c.engine.reconcileNow();
      const [rec] = await bookmarksRepo.byIndex('chromeBookmarkId', node.id);
      if (!rec) throw new AppError('INTERNAL', 'O favorito foi criado no Chrome mas não foi encontrado no banco.');
      const next: Bookmark = { ...rec, tags: await this.validTags(input.tags), description: clip(input.description, 2000), notes: clip(input.notes, 20000), excluded: input.excluded === true ? true : undefined, updatedAt: this.c.now() };
      await withTx(['bookmarks'], 'readwrite', (tx) => bookmarksRepo.put(tx, next));
      this.c.bus.emit('bookmark', 'tag');
      return next;
    });
  }

  update(id: string, patch: BookmarkPatch): Promise<Bookmark> {
    return this.c.engine.exclusive('bookmarks.update', async () => {
      const cur = await this.get(id);
      const url = patch.url !== undefined ? sanitizeUrl(patch.url) : cur.url;
      if (!url) throw new AppError('INVALID', 'Endereço inválido: use http:// ou https://.');
      const title = patch.title !== undefined ? (clip(patch.title, 500)?.trim() || url) : cur.title;
      if ((title !== cur.title || url !== cur.url) && cur.chromeBookmarkId) {
        await this.c.chrome.update(cur.chromeBookmarkId, { title, url });
        this.c.engine.guard.expect('changed', cur.chromeBookmarkId);
      }
      const next: Bookmark = {
        ...cur, title, url, domain: getDomain(url), updatedAt: this.c.now(),
        status: url !== cur.url ? 'not verify' : cur.status, // outro endereço: o resultado antigo não vale
        tags: patch.tags !== undefined ? await this.validTags(patch.tags) : cur.tags,
        description: patch.description !== undefined ? clip(patch.description, 2000) : cur.description,
        notes: patch.notes !== undefined ? clip(patch.notes, 20000) : cur.notes,
        excluded: patch.excluded !== undefined ? (patch.excluded ? true : undefined) : cur.excluded,
      };
      await withTx(['bookmarks'], 'readwrite', (tx) => bookmarksRepo.put(tx, next));
      this.c.bus.emit('bookmark', 'tag');
      return next;
    });
  }

  /** Move em lote. Devolve a origem de cada um (a interface usa para "Desfazer"). */
  move(ids: string[], folderId: string, index?: number): Promise<MoveResult> {
    return this.c.engine.exclusive('bookmarks.move', async () => {
      const dest = await this.folder(folderId);
      const res: MoveResult = { moved: [] };
      let at = typeof index === 'number' && index >= 0 ? Math.floor(index) : undefined;
      for (const id of [...new Set(ids.map(String))]) {
        const b = await this.get(id);
        if (!b.chromeBookmarkId) continue;
        if (b.folderId === dest.id && at === undefined) continue; // soltar na própria pasta não faz nada
        res.moved.push({ id, from: { folderId: b.folderId, position: b.position } });
        await this.c.chrome.move(b.chromeBookmarkId, { parentId: dest.chromeFolderId as string, ...(at !== undefined ? { index: at++ } : {}) });
        this.c.engine.guard.expect('moved', b.chromeBookmarkId);
      }
      await this.c.engine.reconcileNow();
      return res;
    });
  }

  /** Exclui para a lixeira (com desfazer). Com a lixeira desligada, exclui de vez. */
  delete(ids: string[]): Promise<{ trashed: number; entryIds: string[] }> {
    return this.c.engine.exclusive('bookmarks.delete', () => this.deleteNow(ids));
  }

  /** Igual a `delete`, mas SEM entrar na fila: só para quem já está dentro de `engine.exclusive`. `forceTrash` guarda na lixeira mesmo com ela desligada. */
  async deleteNow(ids: string[], forceTrash = false): Promise<{ trashed: number; entryIds: string[] }> {
    {
      const s = await this.c.settings();
      const uniq = [...new Set(ids.map(String))];
      const [folders, bookmarks] = await withTx(['folders', 'bookmarks'], 'readonly', async (tx) => [await foldersRepo.all(tx), await bookmarksRepo.all(tx)] as const);
      const found = uniq.filter((id) => bookmarks.some((b) => b.id === id));
      if (!found.length) return { trashed: 0, entryIds: [] };
      const built = buildTrash([], found, folders, bookmarks, { source: 'extension', now: this.c.now() });
      for (const id of built.deleteBookmarkIds) {
        const b = bookmarks.find((x) => x.id === id);
        if (b?.chromeBookmarkId) { await this.c.chrome.remove(b.chromeBookmarkId); this.c.engine.guard.expect('removed', b.chromeBookmarkId); }
      }
      await withTx(['bookmarks', 'trash'], 'readwrite', async (tx) => {
        if (s.trash.enabled || forceTrash) for (const e of built.entries) await req(tx.objectStore('trash').put(e));
        for (const id of built.deleteBookmarkIds) await bookmarksRepo.delete(tx, id);
      });
      this.c.bus.emit('bookmark', 'trash');
      return { trashed: built.deleteBookmarkIds.length, entryIds: s.trash.enabled || forceTrash ? built.entries.map((e) => e.id) : [] };
    }
  }
}
