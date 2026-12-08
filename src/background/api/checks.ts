import type { ApiHost } from './host';
import type { Criterion, GroupSort, CompareMode } from '@/modules/checks/duplicates';

export const checksApi = (h: ApiHost) => ({
    duplicates: async (criterion: Criterion, sort?: GroupSort, threshold?: number) => { await h.ready(); return h.checks.duplicates(criterion, sort, threshold); },
    keepOne: async (keepId: string, removeIds: string[], merge: boolean) => { await h.ready(); return h.checks.keepOne(keepId, removeIds, merge === true); },
    compare: async (a: string, b: string, mode: CompareMode, subfolders: boolean) => { await h.ready(); return h.checks.compare(String(a), String(b), mode, subfolders === true); },
    setExcludedMany: async (ids: string[], value: boolean) => { await h.ready(); return h.checks.setExcludedMany(ids, value === true); },
    classifyStart: async (o?: { skipBroken?: boolean; skipBlocked?: boolean; skipRedirected?: boolean }) => { await h.ready(); const r = await h.checks.classifyStart({ skipBroken: o?.skipBroken === undefined ? undefined : o.skipBroken === true, skipBlocked: o?.skipBlocked === undefined ? undefined : o.skipBlocked === true, skipRedirected: o?.skipRedirected === undefined ? undefined : o.skipRedirected === true }); h.processes.watch(); return r; },
    classifyStatus: async () => { await h.ready(); return h.checks.classifyStatus(); },
    classifyCancel: async () => { await h.ready(); h.checks.classifyCancel(); },
    resourceList: async () => { await h.ready(); return h.checks.resourceList(); },
    removeResourceTag: async (ids: string[]) => { await h.ready(); return h.checks.removeResourceTag(ids); },
    linkResults: async () => { await h.ready(); return h.checks.results(); },
    linkReport: async () => { await h.ready(); return h.checks.linkReport(); },
    linkStatus: async () => { await h.ready(); return h.checks.status(); },
    linkStart: async (ids?: string[], skipExcluded?: boolean) => { await h.ready(); const r = await h.checks.start({ ids, skipExcluded }); h.processes.watch(); return r; },
    linkCancel: async () => { await h.ready(); h.checks.cancel(); },
    linkAction: async (action: 'useFinalUrl' | 'ignore' | 'unignore' | 'forget', ids: string[]) => { await h.ready(); return h.checks.linkAction(action, ids); },
});
