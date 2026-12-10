import { describe, expect, it, vi } from 'vitest';
import { isNewTabUrl, redirectIncognitoNewTab } from '@/background/incognito-home';

const mk = (perm = true) => ({ hasTabsPermission: async () => perm, navigate: vi.fn(async () => {}), homeUrl: 'chrome-extension://x/app.html' });
describe('nova aba anônima → página inicial do Fenix', () => {
  it('reconhece o endereço da nova aba', () => {
    expect(isNewTabUrl('chrome://newtab/')).toBe(true);
    expect(isNewTabUrl('chrome://newtab')).toBe(true);
    expect(isNewTabUrl('https://example.com/')).toBe(false);
    expect(isNewTabUrl(undefined)).toBe(false);
  });
  it('redireciona aba anônima em branco', async () => {
    const d = mk(); expect(await redirectIncognitoNewTab({ id: 5, incognito: true, pendingUrl: 'chrome://newtab/' }, d)).toBe(true);
    expect(d.navigate).toHaveBeenCalledWith(5, 'chrome-extension://x/app.html');
  });
  it('não mexe em aba normal, em link aberto nem sem a permissão tabs', async () => {
    const a = mk(); expect(await redirectIncognitoNewTab({ id: 1, incognito: false, pendingUrl: 'chrome://newtab/' }, a)).toBe(false);
    const b = mk(); expect(await redirectIncognitoNewTab({ id: 2, incognito: true, pendingUrl: 'https://example.com/' }, b)).toBe(false);
    const c = mk(false); expect(await redirectIncognitoNewTab({ id: 3, incognito: true, pendingUrl: 'chrome://newtab/' }, c)).toBe(false);
    const e = mk(); expect(await redirectIncognitoNewTab({ id: -1, incognito: true, pendingUrl: 'chrome://newtab/' }, e)).toBe(false);
    for (const d of [a, b, c, e]) expect(d.navigate).not.toHaveBeenCalled();
  });
});
