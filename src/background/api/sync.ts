import type { ApiHost } from './host';

export const syncApi = (h: ApiHost) => ({ now: async () => { await h.ready(); return h.engine.reconcile(); } });
