/** Fachada sobre `chrome.topSites` + permissão opcional. */
export interface TopSite { title: string; url: string }
export interface TopSitesApi { has(): Promise<boolean>; get(): Promise<TopSite[]> }
export class ChromeTopSitesAdapter implements TopSitesApi {
  async has(): Promise<boolean> { try { return await chrome.permissions.contains({ permissions: ['topSites'] }); } catch { return false; } }
  async get(): Promise<TopSite[]> { const r = await chrome.topSites.get(); return r.filter((x) => !!x.url).map((x) => ({ title: x.title ?? '', url: x.url })); }
}
