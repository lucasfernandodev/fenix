import type { ApiHost } from './host';

export const tagsApi = (h: ApiHost) => ({
    list: async () => { await h.ready(); return h.tags.list(); },
    create: async (name: string, color?: string, description?: string) => { await h.ready(); return h.tags.create(name, color, description); },
    update: async (id: string, patch: { name?: string; color?: string; description?: string }) => { await h.ready(); return h.tags.update(id, patch); },
    delete: async (id: string) => { await h.ready(); return h.tags.delete(id); },
    bookmarksOf: async (id: string) => { await h.ready(); return h.tags.bookmarksOf(String(id)); },
    apply: async (bookmarkIds: string[], add: string[], remove?: string[]) => { await h.ready(); return h.tags.apply(bookmarkIds, add, remove); },
});
