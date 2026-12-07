import type { ApiHost } from './host';

export const sessionsApi = (h: ApiHost) => ({
    list: async () => { await h.ready(); return h.sessions.list(); },
    get: async (id: string) => { await h.ready(); return h.sessions.get(String(id)); },
    remove: async (id: string) => { await h.ready(); return h.sessions.remove(String(id)); },
    saveNow: async () => { await h.ready(); return h.sessions.saveNow(); },
    snapshot: async () => { await h.ready(); return h.sessions.snapshot(); },
    offer: async () => { await h.ready(); return h.sessions.offer(); },
    dismiss: async (id: string) => { await h.ready(); return h.sessions.dismiss(String(id)); },
    open: async (id: string, o?: { indexes?: number[]; skipOpen?: boolean; lazy?: boolean }) => { await h.ready(); return h.sessions.open(String(id), o ?? {}); },
});
