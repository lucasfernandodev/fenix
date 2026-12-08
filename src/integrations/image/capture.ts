/** `wait`: 'load' espera a página terminar de carregar e depois `delayMs`; 'timeout' fotografa depois de `delayMs`, carregada ou não. */
export type CaptureWait = 'load' | 'timeout';
export type Capturer = (url: string, delayMs: number, signal: AbortSignal, wait?: CaptureWait) => Promise<Blob>;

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
/** Espera a navegação “pegar” (a aba já tem o endereço do site): fotografar antes disso falha por falta de acesso à página. */
const waitCommitted = async (tabId: number, signal: AbortSignal, ms = 15000): Promise<void> => {
  const end = Date.now() + ms;
  while (Date.now() < end) {
    if (signal.aborted) throw new Error('Cancelado.');
    const t = await chrome.tabs.get(tabId).catch(() => null);
    if (t?.url && /^https?:/i.test(t.url)) return;
    await sleep(100, signal);
  }
  throw new Error('A página demorou demais para responder.');
};
const sleep = (ms: number, signal?: AbortSignal): Promise<void> => new Promise<void>((resolve, reject) => {
  if (signal?.aborted) { reject(new Error('Cancelado.')); return; }
  const ab = () => { clearTimeout(t); reject(new Error('Cancelado.')); };
  const t = setTimeout(() => { signal?.removeEventListener('abort', ab); resolve(); }, ms);
  signal?.addEventListener('abort', ab, { once: true });
});

/**
 * Captura real. Antes de abrir qualquer coisa procura uma aba já aberta com o mesmo endereço:
 *  - achou: usa essa aba (traz para frente, fotografa e devolve o foco à aba anterior; a aba NÃO é fechada);
 *  - não achou: abre uma aba nova com o endereço, fotografa e fecha só essa aba.
 * Exige `<all_urls>` (a mesma permissão das miniaturas).
 */
export const browserCapturer: Capturer = async (url, delayMs, signal, wait = 'load') => {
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
      if (wait === 'load') await waitComplete(tabId, signal);
      else await waitCommitted(tabId, signal);
      await sleep(delayMs, signal);
    } else {
      await chrome.tabs.update(tabId, { active: true });
      await waitComplete(tabId, signal); // aba descartada recarrega ao ficar ativa
      await sleep(Math.min(delayMs, 700), signal); // a página já estava pronta: só dá tempo de redesenhar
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
