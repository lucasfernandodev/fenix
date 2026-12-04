export type Capturer = (url: string, delayMs: number, signal: AbortSignal) => Promise<Blob>;

/** Captura real: abre uma janela temporária, espera carregar + atraso, fotografa e fecha. Exige `<all_urls>`. */
export const browserCapturer: Capturer = async (url, delayMs, signal) => {
  const win = await chrome.windows.create({ url, type: 'popup', width: 1024, height: 768, focused: true });
  try {
    const tabId = win.tabs?.[0]?.id; if (tabId === undefined || win.id === undefined) throw new Error('Janela de captura não abriu.');
    await new Promise<void>((resolve, reject) => {
      const done = (e?: Error) => { chrome.tabs.onUpdated.removeListener(on); clearTimeout(t); signal.removeEventListener('abort', ab); e ? reject(e) : resolve(); };
      const on = (id: number, info: chrome.tabs.TabChangeInfo) => { if (id === tabId && info.status === 'complete') done(); };
      const ab = () => done(new Error('Cancelado.')); const t = setTimeout(() => done(new Error('A página demorou demais para carregar.')), 20000);
      chrome.tabs.onUpdated.addListener(on); signal.addEventListener('abort', ab);
      chrome.tabs.get(tabId).then((tb) => { if (tb.status === 'complete') done(); }).catch(() => undefined);
    });
    await new Promise((r) => setTimeout(r, delayMs));
    if (signal.aborted) throw new Error('Cancelado.');
    const data = await chrome.tabs.captureVisibleTab(win.id, { format: 'jpeg', quality: 85 });
    return await (await fetch(data)).blob();
  } finally { if (win.id !== undefined) await chrome.windows.remove(win.id).catch(() => undefined); }
};
