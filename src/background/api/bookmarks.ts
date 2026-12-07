import type { ApiHost } from './host';
import type { BookmarkInput, BookmarkPatch } from '@/modules/bookmarks/service';

export const bookmarksApi = (h: ApiHost) => ({
    get: async (id: string) => { await h.ready(); return h.bookmarks.get(id); },
    inFolder: async (folderId: string) => { await h.ready(); return h.bookmarks.inFolder(String(folderId)); },
    count: async () => { await h.ready(); return h.bookmarks.count(); },
    find: async (filter: { tagId?: string; query?: string; limit?: number }) => {
      await h.ready();
      const f = filter ?? {};
      if (typeof f.query === 'string' && f.query.trim() && !f.tagId) { const st = await h.settings.get(); return (await h.search.run(f.query, f.limit ?? st.search.maxResults)).items; }
      return h.bookmarks.find(f);
    },
    related: async (id: string) => { await h.ready(); const st = await h.settings.get(); return h.search.related(String(id), { criteria: st.related.criteria as Array<'domain' | 'sharedTags'> }); },
    create: async (input: BookmarkInput) => { await h.ready(); return h.bookmarks.create(input); },
    update: async (id: string, patch: BookmarkPatch) => { await h.ready(); return h.bookmarks.update(id, patch); },
    move: async (ids: string[], folderId: string, index?: number) => { await h.ready(); return h.bookmarks.move(ids, folderId, index); },
    delete: async (ids: string[]) => { await h.ready(); return h.bookmarks.delete(ids); },
});
