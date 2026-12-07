import type { ApiHost } from './host';

export const searchApi = (h: ApiHost) => ({
    run: async (text: string) => { await h.ready(); const st = await h.settings.get(); return h.search.run(String(text ?? ''), st.search.maxResults); },
    recent: async () => { await h.ready(); return h.search.recent(); },
    addRecent: async (text: string) => { await h.ready(); const st = await h.settings.get(); return st.search.saveRecent ? h.search.addRecent(text) : h.search.recent(); },
    removeRecent: async (text: string) => { await h.ready(); return h.search.removeRecent(String(text)); },
    clearRecent: async () => { await h.ready(); await h.search.clearRecent(); },
});
