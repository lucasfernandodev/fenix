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
 * Captura real, SEM tirar o foco de ninguém: a página abre numa janela própria, sem foco (`focused: false`),
 * onde a aba é a ativa (o Chrome só fotografa a aba visível de uma janela); a janela é fechada ao final.
 * As abas e a janela que a pessoa está usando não são tocadas (nada é ativado nem fechado nelas).
 * Exige `<all_urls>` (a mesma permissão das miniaturas).
 */
export const browserCapturer: Capturer = async (url, delayMs, signal, wait = 'load') => {
  const win = await chrome.windows.create({ url, focused: false, type: 'normal', state: 'normal', width: 1280, height: 800 });
  const winId = win.id; const tabId = win.tabs?.[0]?.id;
  try {
    if (winId === undefined || tabId === undefined) throw new Error('A janela de captura não abriu.');
    if (wait === 'load') await waitComplete(tabId, signal); else await waitCommitted(tabId, signal);
    await sleep(delayMs, signal);
    if (signal.aborted) throw new Error('Cancelado.');
    const data = await chrome.tabs.captureVisibleTab(winId, { format: 'jpeg', quality: 85 });
    return await (await fetch(data)).blob();
  } finally {
    if (winId !== undefined) await chrome.windows.remove(winId).catch(() => undefined);
  }
};
