import type { ApiHost } from './host';
import { mergeHistory } from '@/integrations/chrome-history/adapter';

export const historyApi = (h: ApiHost) => ({
    /** `granted:false` quando falta a permissão opcional: a interface pede (com clique) e repete. */
    search: async (text: string) => {
      await h.ready();
      const st = await h.settings.get();
      const q = String(text ?? '').trim().slice(0, 200);
      if (!st.search.history) return { enabled: false, granted: false, items: [] };
      if (!(await h.history.has())) return { enabled: true, granted: false, items: [] };
      if (!q) return { enabled: true, granted: true, items: [] };
      return { enabled: true, granted: true, items: mergeHistory(await h.history.search(q, 400), st.search.historySort, q, 50) };
    },
});
