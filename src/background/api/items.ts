import type { ApiHost } from './host';
import type { ItemRef } from '@/modules/items/service';

export const itemsApi = (h: ApiHost) => ({
    move: async (items: ItemRef[], folderId: string, index?: number) => { await h.ready(); return h.items.move(items, String(folderId), index); },
    restore: async (moved: Array<ItemRef & { from: { folderId: string; position: number } }>) => { await h.ready(); return h.items.restore(moved); },
    copy: async (items: ItemRef[], folderId: string, index?: number) => { await h.ready(); return h.items.copy(items, String(folderId), index); },
});
