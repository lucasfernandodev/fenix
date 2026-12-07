import type { ApiHost } from './host';

export const settingsApi = (h: ApiHost) => ({
    get: async () => { await h.ready(); return h.settings.get(); },
    update: async (patch: unknown) => { await h.ready(); return h.settings.update(patch); },
});
