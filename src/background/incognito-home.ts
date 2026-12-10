import type { TabInfo } from '@/integrations/chrome-tabs/port';

/** O Chrome não deixa extensões trocar a nova aba ANÔNIMA (chrome_url_overrides só vale nas janelas normais).
 *  Alternativa: ao nascer uma aba anônima em branco (nova aba), leva-a para a página inicial do Fenix.
 *  Precisa da permissão `tabs` (sem ela o endereço da aba vem vazio e não dá para saber se é a nova aba). */
const NTP = /^(chrome:\/\/newtab\/?|chrome-search:\/\/local-ntp\/local-ntp\.html|chrome:\/\/new-tab-page\/?)$/;
export const isNewTabUrl = (u: string | undefined): boolean => !!u && NTP.test(u);

export async function redirectIncognitoNewTab(tab: Pick<TabInfo, 'id' | 'incognito' | 'url' | 'pendingUrl'>, d: { hasTabsPermission(): Promise<boolean>; navigate(id: number, url: string): Promise<void>; homeUrl: string }): Promise<boolean> {
  if (!tab.incognito || tab.id < 0) return false;
  if (!isNewTabUrl(tab.pendingUrl) && !isNewTabUrl(tab.url)) return false;
  if (!(await d.hasTabsPermission())) return false;
  await d.navigate(tab.id, d.homeUrl);
  return true;
}
