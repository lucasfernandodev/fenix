/** Fachada sobre `chrome.history` + permissão opcional. Nada do histórico é guardado: lido na hora e devolvido. */
export interface HistoryItem { url: string; title: string; lastVisitTime: number; visitCount: number }
export interface HistoryApi {
  has(): Promise<boolean>;
  search(text: string, maxResults: number): Promise<HistoryItem[]>;
}
export class ChromeHistoryAdapter implements HistoryApi {
  async has(): Promise<boolean> { try { return await chrome.permissions.contains({ permissions: ['history'] }); } catch { return false; } }
  async search(text: string, maxResults: number): Promise<HistoryItem[]> {
    const r = await chrome.history.search({ text, maxResults, startTime: 0 });
    return r.filter((x) => !!x.url).map((x) => ({ url: x.url as string, title: x.title ?? '', lastVisitTime: x.lastVisitTime ?? 0, visitCount: x.visitCount ?? 0 }));
  }
}

export type HistorySort = 'recent' | 'relevance' | 'visits' | 'alpha';
/** Mesma página (URL sem fragmento) soma visitas e mantém a visita mais recente; depois ordena. */
export function mergeHistory(items: HistoryItem[], sort: HistorySort, text: string, limit: number): HistoryItem[] {
  const by = new Map<string, HistoryItem>();
  for (const it of items) {
    const k = it.url.replace(/#.*$/, '');
    const c = by.get(k);
    if (!c) by.set(k, { ...it }); else { c.visitCount += it.visitCount; if (it.lastVisitTime > c.lastVisitTime) { c.lastVisitTime = it.lastVisitTime; c.title = it.title || c.title; } }
  }
  const terms = text.toLowerCase().split(/\s+/).filter(Boolean);
  const rel = (i: HistoryItem) => terms.reduce((n, t) => n + (i.title.toLowerCase().includes(t) ? 2 : 0) + (i.url.toLowerCase().includes(t) ? 1 : 0), 0);
  const list = [...by.values()];
  const cmp: Record<HistorySort, (a: HistoryItem, b: HistoryItem) => number> = {
    recent: (a, b) => b.lastVisitTime - a.lastVisitTime,
    relevance: (a, b) => rel(b) - rel(a) || b.lastVisitTime - a.lastVisitTime,
    visits: (a, b) => b.visitCount - a.visitCount || b.lastVisitTime - a.lastVisitTime,
    alpha: (a, b) => (a.title || a.url).localeCompare(b.title || b.url, 'pt-BR'),
  };
  return list.sort(cmp[sort]).slice(0, limit);
}
