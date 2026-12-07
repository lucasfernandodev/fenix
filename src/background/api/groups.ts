import type { ApiHost } from './host';

export const groupsApi = (h: ApiHost) => ({
    open: async (id: string, itemIds?: string[]) => { await h.ready(); return h.groupTabs.open(String(id), itemIds); },
    updateItem: async (id: string, itemId: string, url: string, title?: string) => { await h.ready(); return h.groups.updateItem(id, itemId, url, title); },
    list: async () => { await h.ready(); return h.groups.list(); },
    create: async (name: string, color: string) => { await h.ready(); return h.groups.create(name, color); },
    update: async (id: string, patch: { name?: string; color?: string }) => { await h.ready(); return h.groups.update(id, patch); },
    duplicate: async (id: string) => { await h.ready(); return h.groups.duplicate(id); },
    remove: async (id: string) => { await h.ready(); return h.groups.remove(id); },
    addItems: async (id: string, items: Array<{ url: string; title?: string }>) => { await h.ready(); return h.groups.addItems(id, items); },
    removeItems: async (id: string, itemIds: string[]) => { await h.ready(); return h.groups.removeItems(id, itemIds); },
});
