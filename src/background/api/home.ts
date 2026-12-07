import type { ApiHost } from './host';

export const homeApi = (h: ApiHost) => ({
    carousels: async () => { await h.ready(); return h.home.carousels(await h.settings.get()); },
    topSites: async () => { await h.ready(); return h.home.topSites(await h.settings.get()); },
    background: async () => { await h.ready(); return h.home.background(); },
    setBackground: async (dataUrl: string) => { await h.ready(); await h.home.setBackground(dataUrl); const st = await h.settings.get(); await h.settings.update({ homepage: { background: true, backgroundVersion: Math.min(st.homepage.backgroundVersion + 1, 1_000_000) } }); },
    clearBackground: async () => { await h.ready(); await h.home.clearBackground(); await h.settings.update({ homepage: { background: false } }); },
});
