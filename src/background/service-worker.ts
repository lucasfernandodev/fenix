import { APP_PAGE, MESSAGE_TAG } from '@/core/constants';
import { chromeMarkers } from '@/modules/data-safety/markers';
import { registerBookmarkListeners } from '@/integrations/chrome-bookmarks/listeners';
import { Runtime } from './runtime';

const runtime = new Runtime({
  bookmarks: chrome.bookmarks as never,
  markers: chromeMarkers(chrome.storage.local as never),
  origin: chrome.runtime.getURL(''),
  manifestPermissions: chrome.runtime.getManifest().permissions as string[],
  grantedPermissions: async () => (await chrome.permissions.getAll()).permissions ?? [],
});

registerBookmarkListeners(chrome.bookmarks as never, (kind, id) => runtime.onNativeEvent(kind, id));

// Listeners SÍNCRONOS no escopo global: é o que acorda o worker.
chrome.runtime.onMessage.addListener((msg, sender, sendResponse) => {
  if (sender.id !== chrome.runtime.id || !msg || typeof msg !== 'object' || (msg as Record<string, unknown>)[MESSAGE_TAG] !== 'call') return false;
  void runtime.handle(msg as { method: string; args?: unknown[] }).then(sendResponse);
  return true;
});

// Muda algo? A interface é avisada e refaz só as consultas das entidades afetadas.
runtime.bus.subscribe((entities) => { void chrome.runtime.sendMessage({ [MESSAGE_TAG]: 'event', entities }).catch(() => {}); });

chrome.runtime.onInstalled.addListener(() => { void runtime.boot().catch(() => {}); });
chrome.runtime.onStartup.addListener(() => { void runtime.boot().catch(() => {}); });

chrome.action.onClicked.addListener(() => { void chrome.tabs.create({ url: chrome.runtime.getURL(APP_PAGE) }); });
chrome.commands.onCommand.addListener((cmd) => { if (cmd === 'open-dashboard') void chrome.tabs.create({ url: chrome.runtime.getURL(APP_PAGE) }); });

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
