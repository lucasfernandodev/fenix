// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from 'vitest';
import { applyTheme } from '@/ui-core/context';

afterEach(() => { vi.unstubAllGlobals(); document.documentElement.removeAttribute('data-incognito'); document.documentElement.style.removeProperty('--accent'); });
const win = (inc: boolean) => vi.stubGlobal('chrome', { extension: { inIncognitoContext: inc } });
describe('destaque no modo anônimo', () => {
  it('janela normal usa a cor escolhida', () => {
    win(false); applyTheme('dark', '#112233');
    expect(document.documentElement.style.getPropertyValue('--accent')).toBe('#112233'); expect(document.documentElement.hasAttribute('data-incognito')).toBe(false);
  });
  it('janela anônima marca data-incognito e não aplica a cor escolhida', () => {
    win(true); applyTheme('dark', '#112233');
    expect(document.documentElement.getAttribute('data-incognito')).toBe('true'); expect(document.documentElement.style.getPropertyValue('--accent')).toBe('');
  });
});
