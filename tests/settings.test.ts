import { describe, expect, it } from 'vitest';
import { BY_KEY, DEFAULT_SETTINGS, NOT_OPTIONS, OPTIONS, mergeSettings, safeKey, sanitizeSettings } from '@/modules/settings/registry';

const leaves = (o: unknown, p = ''): string[] => (o && typeof o === 'object' && !Array.isArray(o) && p.split('.').length < 2 ? Object.entries(o as object).flatMap(([k, v]) => leaves(v, p ? `${p}.${k}` : k)) : [p]);

describe('registro de opções', () => {
  it('toda opção do objeto de configurações está no registro, e vice-versa', () => {
    const keys = leaves(DEFAULT_SETTINGS).filter((k) => !NOT_OPTIONS.has(k));
    expect(keys.sort()).toEqual(OPTIONS.map((o) => o.key).sort());
  });
  it('chaves são únicas e seguras', () => {
    expect(new Set(OPTIONS.map((o) => o.key)).size).toBe(OPTIONS.length);
    for (const o of OPTIONS) expect(safeKey(o.key), o.key).toBe(true);
    for (const k of ['__proto__.x', 'a.constructor', 'sem-ponto', 'a.b.c']) expect(safeKey(k), k).toBe(false);
  });
  it('o padrão de cada opção é válido para ela mesma', () => {
    for (const o of OPTIONS) expect(sanitizeSettings({}) && BY_KEY.get(o.key)).toBeTruthy();
    expect(DEFAULT_SETTINGS.general.reuseNewTab).toBe(true);
    expect(DEFAULT_SETTINGS.automation.skipAssets).toBe(true);
    expect(DEFAULT_SETTINGS.manager.viewMode).toBe('list');
  });
  it('lixo vira padrão, valor bom é mantido, cada opção é validada sozinha', () => {
    const s = sanitizeSettings({ appearance: { theme: 'neon', accent: '#ABCDEF', density: 'compact' }, sync: { reconcileMinutes: 2 }, search: { maxResults: 'x' }, general: { reuseNewTab: false } });
    expect(s.appearance).toEqual({ theme: 'dark', accent: '#abcdef', density: 'compact' });
    expect(s.sync.reconcileMinutes).toBe(30);
    expect(s.search.maxResults).toBe(200);
    expect(s.general.reuseNewTab).toBe(false);
    expect(sanitizeSettings(null)).toEqual(DEFAULT_SETTINGS);
    expect(sanitizeSettings('x' as never)).toEqual(DEFAULT_SETTINGS);
  });
  it('listas: remove duplicatas, URLs inválidas e respeita o limite', () => {
    const s = sanitizeSettings({ homepage: { hiddenTopSites: ['https://a.com', 'https://a.com', 'javascript:x', ' https://b.com '] }, thumbnails: { excludedDomains: Array.from({ length: 400 }, (_, i) => `d${i}.com`) } });
    expect(s.homepage.hiddenTopSites).toEqual(['https://a.com', 'https://b.com']);
    expect(s.thumbnails.excludedDomains).toHaveLength(300);
  });
  it('carrosséis, prioridades e painéis do Reorganizar são limpos', () => {
    const s = sanitizeSettings({
      carousels: { items: [{ folderPath: 'A/B', hidden: 1, layout: 'x', itemsVisible: 99 }, { folderPath: '' }, 5] },
      priorities: { domains: { 'a.com': 'high', 'b.com': 'ultra', __proto__: 'high' } },
      manager: { reorganize: { left: { tabs: [{ kind: 'folder', ref: 'x' }, { kind: 'hack' }], active: 9 }, activePane: 'right' } },
    });
    expect(s.carousels.items).toEqual([{ folderPath: 'A/B', hidden: false, layout: 'comfortable', itemsVisible: 12, thumbs: false, sort: 'default' }]);
    expect(s.priorities.domains).toEqual({ 'a.com': 'high' });
    const r = s.manager.reorganize as { left: { tabs: unknown[]; active: number }; right: { tabs: unknown[] }; activePane: string };
    expect(r.left.tabs).toEqual([{ kind: 'folder', ref: 'x' }]); expect(r.left.active).toBe(0); expect(r.right.tabs).toHaveLength(1); expect(r.activePane).toBe('right');
  });
  it('mescla por módulo sem deixar passar chaves perigosas', () => {
    const s = mergeSettings(DEFAULT_SETTINGS, { appearance: { theme: 'light' }, __proto__: { x: 1 }, constructor: { y: 1 }, general: { __proto__: { z: 1 } } });
    expect(s.appearance.theme).toBe('light');
    expect(s.appearance.density).toBe('comfortable');
    expect(({} as Record<string, unknown>).x).toBeUndefined();
  });
  it('fundo dos carrosséis: padrão 0 (sem fundo) e limites 0–100 / 0–24', () => {
    expect(DEFAULT_SETTINGS.homepage.carouselOpacity).toBe(0); expect(DEFAULT_SETTINGS.homepage.carouselBlur).toBe(0);
    const s = sanitizeSettings({ homepage: { carouselOpacity: 500, carouselBlur: -4 } });
    expect(s.homepage.carouselOpacity).toBe(0); expect(s.homepage.carouselBlur).toBe(0); // fora do limite volta ao padrão
    expect(sanitizeSettings({ homepage: { carouselOpacity: 60, carouselBlur: 12 } }).homepage).toMatchObject({ carouselOpacity: 60, carouselBlur: 12 });
    expect(sanitizeSettings({ homepage: { carouselOpacity: 'x', carouselBlur: 99 } }).homepage).toMatchObject({ carouselOpacity: 0, carouselBlur: 0 });
  });
});

describe('F9: opções da interface', () => {
  it('folderThumbs foi removida (nunca teve efeito): chave antiga é ignorada ao importar', () => {
    expect(BY_KEY.has('ui.folderThumbs')).toBe(false);
    const s = sanitizeSettings({ ui: { folderThumbs: false, showFavicons: false, folderSort: 'alpha' } });
    expect((s.ui as Record<string, unknown>).folderThumbs).toBeUndefined();
    expect(s.ui.showFavicons).toBe(false); expect(s.ui.folderSort).toBe('alpha');
  });
  it('ui.folderSort e appearance.density validam o conjunto permitido', () => {
    expect(sanitizeSettings({ ui: { folderSort: 'xyz' } }).ui.folderSort).toBe('default');
    expect(sanitizeSettings({ appearance: { density: 'compact' } }).appearance.density).toBe('compact');
    expect(sanitizeSettings({ appearance: { density: 'huge' } }).appearance.density).toBe('comfortable');
  });
});
