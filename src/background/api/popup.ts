import type { ApiHost } from './host';
import type { PageInfo } from '@/modules/popup/service';

export const popupApi = (h: ApiHost) => ({
    suggest: async (url: string) => { await h.ready(); return h.popup.suggest(String(url)); },
    domainBookmarks: async (domain: string) => { await h.ready(); return h.popup.domainBookmarks(String(domain)); },
    merge: async (targetId: string, page: PageInfo) => { await h.ready(); return h.popup.merge(String(targetId), page); },
});
