import type { ApiHost } from './host';

export const foldersApi = (h: ApiHost) => ({
    tree: async () => { await h.ready(); return h.folders.tree(); },
    create: async (name: string, parentId: string, excluded?: boolean) => { await h.ready(); return h.folders.create(name, parentId, excluded === true); },
    rename: async (id: string, name: string) => { await h.ready(); return h.folders.rename(id, name); },
    move: async (id: string, parentId: string, index?: number) => { await h.ready(); return h.folders.move(id, parentId, index); },
    delete: async (id: string) => { await h.ready(); return h.folders.delete(id); },
    setExcluded: async (id: string, value: boolean) => { await h.ready(); return h.folders.setExcluded(id, value === true); },
});
