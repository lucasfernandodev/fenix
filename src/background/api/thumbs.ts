import type { ApiHost } from './host';
import type { ManualSpec, Redo, ThumbMode, ThumbService } from '@/modules/thumbs/service';

export const thumbsApi = (h: ApiHost) => ({
    images: async (urls: string[]) => { await h.ready(); return h.thumbs.images(urls.map(String).slice(0, 500)); },
    folderPreviews: async (ids: string[]) => { await h.ready(); return h.thumbs.folderPreviews(ids.map(String).slice(0, 80)); },
    status: async (urls: string[]) => { await h.ready(); return h.thumbs.status(urls.map(String).slice(0, 500)); },
    usage: async () => { await h.ready(); return h.thumbs.usage(); },
    jobStatus: async () => { await h.ready(); return h.thumbs.jobStatus(); },
    plan: async (t: { urls?: string[]; folderId?: string; subfolders?: boolean }) => { await h.ready(); return h.thumbs.plan({ urls: Array.isArray(t.urls) ? t.urls.map(String).slice(0, 5000) : undefined, folderId: t.folderId === undefined ? undefined : String(t.folderId), subfolders: t.subfolders === true }); },
    start: async (o: { urls?: string[]; folderId?: string; subfolders?: boolean; mode: ThumbMode; redo: Redo; skipBrokenRedirect?: boolean; skipDuplicates?: boolean; captureWait?: 'load' | 'timeout'; captureDelayMs?: number }) => { await h.ready(); const r = await h.thumbs.start({ ...o, urls: Array.isArray(o.urls) ? o.urls.map(String).slice(0, 5000) : undefined, folderId: o.folderId === undefined ? undefined : String(o.folderId), subfolders: o.subfolders === true, skipBrokenRedirect: o.skipBrokenRedirect === true, skipDuplicates: o.skipDuplicates !== false, captureWait: o.captureWait === 'timeout' ? 'timeout' : o.captureWait === 'load' ? 'load' : undefined, captureDelayMs: typeof o.captureDelayMs === 'number' ? o.captureDelayMs : undefined }); h.processes.watch(); return r; },
    cancel: async () => { await h.ready(); h.thumbs.cancel(); },
    setManual: async (url: string, spec: ManualSpec) => { await h.ready(); return h.thumbs.setManual(String(url), spec); },
    remove: async (scope: Parameters<ThumbService['remove']>[0]) => { await h.ready(); return h.thumbs.remove(scope); },
    lastResponse: async (url: string) => { await h.ready(); return h.thumbs.lastResponse(String(url)); },
});
