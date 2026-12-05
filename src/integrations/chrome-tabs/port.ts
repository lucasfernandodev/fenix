export interface TabInfo { id: number; windowId: number; index: number; url?: string; pendingUrl?: string; title?: string; pinned: boolean; active: boolean; incognito: boolean; discarded: boolean }
/** Abas do navegador. Sem a permissão `tabs`, `url` e `title` vêm vazios. */
export interface TabsPort {
  query(q?: { windowId?: number }): Promise<TabInfo[]>;
  get(id: number): Promise<TabInfo | null>;
  create(url: string, active: boolean): Promise<TabInfo>;
  discard(id: number): Promise<void>;
  activate(id: number): Promise<void>;
  remove(id: number): Promise<void>;
  /** Mensagem para a página da extensão na aba; undefined se ninguém responder a tempo. */
  ping(id: number, msg: unknown, timeoutMs: number): Promise<unknown>;
  hasTabsPermission(): Promise<boolean>;
}

const info = (t: chrome.tabs.Tab): TabInfo => ({ id: t.id ?? -1, windowId: t.windowId, index: t.index, url: t.url, pendingUrl: t.pendingUrl, title: t.title, pinned: t.pinned, active: t.active, incognito: t.incognito, discarded: !!t.discarded });
export const chromeTabsPort: TabsPort = {
  query: async (q) => (await chrome.tabs.query(q ?? {})).map(info),
  get: async (id) => { try { return info(await chrome.tabs.get(id)); } catch { return null; } },
  create: async (url, active) => info(await chrome.tabs.create({ url, active })),
  discard: async (id) => { try { await chrome.tabs.discard(id); } catch { /* aba ativa ou já carregando */ } },
  activate: async (id) => { await chrome.tabs.update(id, { active: true }); },
  remove: async (id) => { try { await chrome.tabs.remove(id); } catch { /* já fechada */ } },
  ping: (id, msg, timeoutMs) => new Promise((resolve) => {
    const t = setTimeout(() => resolve(undefined), timeoutMs);
    chrome.tabs.sendMessage(id, msg).then((r) => { clearTimeout(t); resolve(r); }, () => { clearTimeout(t); resolve(undefined); });
  }),
  hasTabsPermission: async () => { try { return await chrome.permissions.contains({ permissions: ['tabs'] }); } catch { return false; } },
};
