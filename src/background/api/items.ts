import type { ApiHost } from './host';
import type { ConflictChoice, ItemRef } from '@/modules/items/service';

const CHOICES = ['skip', 'both', 'replace'];
const pick = (c: unknown): ConflictChoice => (CHOICES.includes(c as string) ? (c as ConflictChoice) : 'both');

export const itemsApi = (h: ApiHost) => ({
    move: async (items: ItemRef[], folderId: string, index?: number, choice?: ConflictChoice) => { await h.ready(); return h.items.move(items, String(folderId), index, pick(choice)); },
    conflicts: async (items: ItemRef[], folderId: string, op?: string) => { await h.ready(); return h.items.conflicts(items, String(folderId), op === 'copy' ? 'copy' : 'move'); },
    precheck: async (items: ItemRef[], folderId: string) => { await h.ready(); return h.items.precheck(items, String(folderId)); },
    restore: async (moved: Array<ItemRef & { from: { folderId: string; position: number } }>) => { await h.ready(); return h.items.restore(moved); },
    copy: async (items: ItemRef[], folderId: string, index?: number, choice?: ConflictChoice) => { await h.ready(); return h.items.copy(items, String(folderId), index, pick(choice)); },
});
