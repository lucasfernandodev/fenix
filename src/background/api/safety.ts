import type { ApiHost } from './host';

export const safetyApi = (h: ApiHost) => ({
    status: async () => { await h.boot(); return h.safety.refresh(); },
    retry: async () => { await h.boot(true); return h.safety.status(); },
    accept: async (word: string) => { await h.boot(); const s = await h.safety.accept(word); h.invalidateBoot(); await h.boot(); return s; },
    diagnostics: async () => { await h.boot(); return h.safety.diagnostics(); },
    verifyIntegrity: async () => { await h.boot(); return h.safety.verifyIntegrity(); },
    notePersistence: async (granted: boolean | null) => { await h.boot(); await h.safety.notePersistence(granted); },
});
