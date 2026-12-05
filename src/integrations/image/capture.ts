export type Capturer = (url: string, delayMs: number, signal: AbortSignal) => Promise<Blob>;

/** Mesma página para fins de captura: ignora #âncora e a barra final. */
export const sameTabUrl = (a: string, b: string): boolean => {
  const n = (u: string) => { try { const x = new URL(u); x.hash = ''; return x.href.replace(/\/$/, ''); } catch { return u; } };
  return n(a) === n(b);
};

const waitComplete = (tabId: number, signal: AbortSignal, ms = 20000): Promise<void> => new Promise<void>((resolve, reject) => {
  const done = (e?: Error) => { chrome.tabs.onUpdated.removeListener(on); clearTimeout(t); signal.removeEventListener('abort', ab); e ? reject(e) : resolve(); };
  const on = (id: number, info: chrome.tabs.TabChangeInfo) => { if (id === tabId && info.status === 'complete') done(); };
  const ab = () => done(new Error('Cancelado.')); const t = setTimeout(() => done(new Error('A página demorou demais para carregar.')), ms);
  chrome.tabs.onUpdated.addListener(on); signal.addEventListener('abort', ab);
  chrome.tabs.get(tabId).then((tb) => { if (tb.status === 'complete') done(); }).catch(() => undefined);
});
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

/**
 * Captura real. Antes de abrir qualquer coisa procura uma aba já aberta com o mesmo endereço:
 *  - achou: usa essa aba (traz para frente, fotografa e devolve o foco à aba anterior; a aba NÃO é fechada);
 *  - não achou: abre uma aba nova com o endereço, fotografa e fecha só essa aba.
 * Exige `<all_urls>` (a mesma permissão das miniaturas).
 */
export const browserCapturer: Capturer = async (url, delayMs, signal) => {
  const tabs = await chrome.tabs.query({});
  const existing = tabs.find((t) => t.id !== undefined && t.url && !t.incognito && sameTabUrl(t.url, url));
  const target = existing?.id !== undefined ? existing : null;
  const win = await chrome.windows.getLastFocused({ windowTypes: ['normal'] }).catch(() => null);
  const winId = target ? (existing?.windowId as number) : win?.id;
  const [before] = winId !== undefined ? await chrome.tabs.query({ active: true, windowId: winId }) : [];
  let tabId: number | undefined = target?.id; let opened = false;
  try {
    if (tabId === undefined) {
      const tb = await chrome.tabs.create({ url, active: true, windowId: winId });
      tabId = tb.id; opened = true;
      if (tabId === undefined) throw new Error('A aba de captura não abriu.');
      await waitComplete(tabId, signal);
      await sleep(delayMs);
    } else {
      await chrome.tabs.update(tabId, { active: true });
      await waitComplete(tabId, signal); // aba descartada recarrega ao ficar ativa
      await sleep(Math.min(delayMs, 700)); // a página já estava pronta: só dá tempo de redesenhar
    }
    if (signal.aborted) throw new Error('Cancelado.');
    const wid = (await chrome.tabs.get(tabId)).windowId;
    const data = await chrome.tabs.captureVisibleTab(wid, { format: 'jpeg', quality: 85 });
    return await (await fetch(data)).blob();
  } finally {
    if (opened && tabId !== undefined) await chrome.tabs.remove(tabId).catch(() => undefined);
    if (before?.id !== undefined && before.id !== tabId) await chrome.tabs.update(before.id, { active: true }).catch(() => undefined);
  }
};
