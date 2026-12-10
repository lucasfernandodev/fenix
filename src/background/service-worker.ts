import { APP_PAGE, MESSAGE_TAG } from '@/core/constants';
import { redirectIncognitoNewTab } from './incognito-home';
import { chromeMarkers } from '@/modules/data-safety/markers';
import { registerBookmarkListeners } from '@/integrations/chrome-bookmarks/listeners';
import { Runtime } from './runtime';
import { PAGE_MENU, PageMenu } from './page-menu';

const runtime = new Runtime({
  bookmarks: chrome.bookmarks as never,
  markers: chromeMarkers(chrome.storage.local as never),
  origin: chrome.runtime.getURL(''),
  manifestPermissions: chrome.runtime.getManifest().permissions as string[],
  grantedPermissions: async () => (await chrome.permissions.getAll()).permissions ?? [],
  // Estado que vale só enquanto o navegador está aberto (abas monitoradas, "já fiz o retrato desta abertura").
  store: { get: async <T>(k: string) => (await chrome.storage.session.get(k))[k] as T | undefined, set: async (k: string, v: unknown) => { await chrome.storage.session.set({ [k]: v }); } },
  sessionFlag: { get: async () => !!(await chrome.storage.session.get('fenix:booted'))['fenix:booted'], set: async () => { await chrome.storage.session.set({ 'fenix:booted': true }); } },
  menus: {
    removeAll: () => chrome.contextMenus.removeAll(),
    create: (o) => { chrome.contextMenus.create(o as chrome.contextMenus.CreateProperties, () => void chrome.runtime.lastError); },
    update: async (id, o) => { await chrome.contextMenus.update(id, o); },
  },
});

registerBookmarkListeners(chrome.bookmarks as never, (kind, id) => runtime.onNativeEvent(kind, id));

// Listeners SÍNCRONOS no escopo global: é o que acorda o worker.
chrome.runtime.onMessage.addListener((msg, sender, sendResponse) => {
  if (sender.id !== chrome.runtime.id || !msg || typeof msg !== 'object' || (msg as Record<string, unknown>)[MESSAGE_TAG] !== 'call') return false;
  void runtime.handle(msg as { method: string; args?: unknown[] }).then(sendResponse);
  return true;
});

// Aba única: a página recém-aberta na tela inicial avisa; o worker decide (só vale para aba criada há < 10 s).
chrome.runtime.onMessage.addListener((msg, sender, sendResponse) => {
  if (sender.id !== chrome.runtime.id || !msg || (msg as Record<string, unknown>)[MESSAGE_TAG] !== 'claim' || sender.tab?.id === undefined) return false;
  void runtime.newTab.claim(sender.tab.id).then((reused) => sendResponse({ reused })).catch(() => sendResponse({ reused: false }));
  return true;
});

// Quem fecha ou recarrega a aba do app derruba a porta; sem nenhuma tela aberta, o worker encerra o que não pode seguir sozinho (processos que não rodam em 2º plano / opção desligada).
const guards = new Set<chrome.runtime.Port>();
chrome.runtime.onConnect.addListener((port) => {
  if (port.name !== 'fenix-leave-guard' || port.sender?.id !== chrome.runtime.id) return;
  guards.add(port);
  port.onDisconnect.addListener(() => { guards.delete(port); if (!guards.size) void runtime.processes.onLeft().catch(() => undefined); });
});

// Muda algo? A interface é avisada e refaz só as consultas das entidades afetadas.
runtime.bus.subscribe((entities) => { void chrome.runtime.sendMessage({ [MESSAGE_TAG]: 'event', entities }).catch(() => {}); });

const quiet = (e: unknown) => void e;
const pageMenu = new PageMenu({
  menus: { removeAll: () => chrome.contextMenus.removeAll(), create: (o) => { chrome.contextMenus.create(o as chrome.contextMenus.CreateProperties, () => void chrome.runtime.lastError); }, update: async () => undefined },
  byDomain: (d) => runtime.api.popup.domainBookmarks(d),
  openPopup: async (tab) => {
    try { await chrome.action.openPopup(tab.windowId !== undefined ? { windowId: tab.windowId } : undefined); return; } catch { /* sem openPopup (Chrome antigo) ou sem foco: abre numa janelinha */ }
    await chrome.windows.create({ url: chrome.runtime.getURL('popup.html') + (tab.id !== undefined ? `?tab=${tab.id}` : ''), type: 'popup', width: 400, height: 640 });
  },
  openUrl: async (url) => { await chrome.tabs.create({ url, active: true }); },
  openApp: async (hash = '') => { await chrome.tabs.create({ url: chrome.runtime.getURL(APP_PAGE) + hash }); },
  enabled: async () => { await runtime.ready(); return (await runtime.settings.get()).menus.page; },
});
// Os menus dos grupos e da página são refeitos juntos (removeAll apaga tudo); a página usa a aba ativa.
let menuTimer: ReturnType<typeof setTimeout> | null = null;
const rebuildMenus = () => {
  if (menuTimer) clearTimeout(menuTimer);
  menuTimer = setTimeout(() => { menuTimer = null; void (async () => {
    await runtime.groupTabs.rebuild();
    const [tab] = await chrome.tabs.query({ active: true, lastFocusedWindow: true });
    await pageMenu.build(tab?.url);
    await runtime.groupTabs.refresh(tab?.id);
  })().catch(quiet); }, 250);
};
/** Depois de “Recarregar extensão” a página do app (que o navegador fecha) é reaberta no mesmo lugar. */
const REOPEN_KEY = 'fenix:reopen';
const reopen = async (): Promise<void> => {
  const r = await chrome.storage.local.get(REOPEN_KEY); const url = r[REOPEN_KEY];
  if (typeof url !== 'string' || !url.startsWith(chrome.runtime.getURL(''))) return;
  await chrome.storage.local.remove(REOPEN_KEY); await chrome.tabs.create({ url });
};
chrome.runtime.onInstalled.addListener((d) => { void reopen().catch(quiet); void runtime.boot().then(() => (d.reason === 'install' ? runtime.applyFirstInstallDefaults() : undefined)).then(rebuildMenus).catch(quiet); });
chrome.runtime.onStartup.addListener(() => { void runtime.boot().then(rebuildMenus).catch(quiet); });
runtime.bus.subscribe((entities) => { if (entities.includes('group') || entities.includes('bookmark') || entities.includes('settings')) rebuildMenus(); });
chrome.tabs.onActivated.addListener(() => rebuildMenus());
chrome.tabs.onUpdated.addListener((_id, info, tab) => { if (tab.active && (info.url || info.status === 'complete')) rebuildMenus(); });
chrome.windows.onFocusChanged.addListener(() => rebuildMenus());

// O ícone abre o popup (action.default_popup). Atalhos:
const openApp = (hash = '') => { void chrome.tabs.create({ url: chrome.runtime.getURL(APP_PAGE) + hash }); };
chrome.commands.onCommand.addListener((cmd) => { if (cmd === 'open-dashboard') openApp(); else if (cmd === 'open-manager') openApp('#/manager'); });

// Menu de contexto do navegador (grupos) e abas monitoradas.
chrome.contextMenus.onClicked.addListener((info, tab) => { if (String(info.menuItemId).startsWith(PAGE_MENU)) void pageMenu.onClick(String(info.menuItemId), tab).catch(quiet); else void runtime.groupTabs.onClick(info, tab).catch(quiet); });
chrome.tabs.onActivated.addListener((a) => { void runtime.groupTabs.refresh(a.tabId).catch(quiet); });

// Sessões: retrato das abas, com espera para não gravar a cada clique; fechar a janela não conta.
let snapTimer: ReturnType<typeof setTimeout> | null = null;
const snapshotSoon = () => { if (snapTimer) clearTimeout(snapTimer); snapTimer = setTimeout(() => { snapTimer = null; void runtime.api.sessions.snapshot().catch(quiet); }, 3000); };
chrome.tabs.onCreated.addListener((tab) => {
  snapshotSoon();
  // Nova aba anônima: o Chrome ignora chrome_url_overrides nela; levamos para a página inicial do Fenix.
  void redirectIncognitoNewTab({ id: tab.id ?? -1, incognito: tab.incognito, url: tab.url, pendingUrl: tab.pendingUrl }, {
    hasTabsPermission: () => chrome.permissions.contains({ permissions: ['tabs'] }).catch(() => false),
    navigate: async (id, url) => { await chrome.tabs.update(id, { url }); },
    homeUrl: chrome.runtime.getURL(APP_PAGE),
  }).catch(quiet);
  void runtime.newTab.onCreated({ id: tab.id ?? -1, windowId: tab.windowId, index: tab.index, url: tab.url, pendingUrl: tab.pendingUrl, title: tab.title, pinned: tab.pinned, active: tab.active, incognito: tab.incognito, discarded: !!tab.discarded }).catch(quiet);
});
chrome.tabs.onUpdated.addListener((_id, info) => { if (info.status === 'complete' || info.url) snapshotSoon(); });
chrome.tabs.onMoved.addListener(snapshotSoon);
chrome.tabs.onAttached.addListener(snapshotSoon);
chrome.tabs.onRemoved.addListener((id, info) => { void runtime.groupTabs.forget(id).catch(quiet); if (!info.isWindowClosing) snapshotSoon(); });

// Rotina periódica sobrevive ao encerramento do worker (chrome.alarms). O período vem de sync.reconcileMinutes.
const ALARM = 'fenix-maintenance';
chrome.alarms.onAlarm.addListener((a) => { if (a.name === ALARM) void runtime.maintenance().catch(() => {}); });
void (async () => {
  try {
    const existing = await chrome.alarms.get(ALARM);
    const minutes = await runtime.api.settings.get().then((s) => s.sync.reconcileMinutes).catch(() => 30);
    if (!existing || existing.periodInMinutes !== minutes) await chrome.alarms.create(ALARM, { delayInMinutes: minutes, periodInMinutes: minutes });
  } catch { /* sem alarme: a reconciliação ainda roda na inicialização */ }
})();
