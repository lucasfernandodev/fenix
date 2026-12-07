import type { ApiHost } from './host';

export const trashApi = (h: ApiHost) => ({
    list: async () => { await h.ready(); return h.trash.list(); },
    count: async () => { await h.ready(); return h.trash.count(); },
    restore: async (id: string, targetFolderId?: string) => { await h.ready(); return h.trash.restore(id, targetFolderId); },
    purge: async (ids: string[]) => { await h.ready(); return h.trash.purge(ids); },
    empty: async () => { await h.ready(); return h.trash.empty(); },
});
