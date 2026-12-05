import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { buildBackup, parseBackup } from '@/modules/io/backup';
import { buildNetscapeHtml, parseNetscapeHtml } from '@/modules/io/netscape';
import { buildSettingsFile, planSettings, settingsPatch } from '@/modules/io/settings-file';
import { DEFAULT_SETTINGS, sanitizeSettings } from '@/modules/settings/registry';
import type { Bookmark, Folder, Tag } from '@/core/types';

const fx = (n: string) => readFileSync(new URL(`./fixtures/${n}`, import.meta.url), 'utf8');
const V = '0.6.0';

describe('fixtures congeladas (nunca editar; só adicionar novas por formatVersion)', () => {
  it('backup esquema 2 é importado pela versão atual', () => {
    const p = parseBackup(fx('backup-v2.json'), V);
    expect(p.report.errors).toEqual([]);
    expect(p.folders.map((f) => f.name)).toEqual(['Barra de favoritos', 'Docs', 'Outros favoritos']);
    expect(p.folders.find((f) => f.name === 'Barra de favoritos')?.root).toBe('1');
    expect(p.bookmarks.map((b) => b.title).sort()).toEqual(['MDN', 'Vitest']); // javascript: descartado
    expect(p.report.dropped).toBe(1);
    const mdn = p.bookmarks.find((b) => b.title === 'MDN')!;
    expect(mdn).toMatchObject({ tags: ['Programação'], description: 'Referência web', notes: 'Anotação longa' });
    expect(p.bookmarks.find((b) => b.title === 'Vitest')?.excluded).toBe(true);
    expect(p.tags).toEqual([{ name: 'Programação', color: '#7ee0a8', description: undefined }]);
  });
  it('configurações v1: válidas, inválidas, desconhecidas, locais e perigosas', () => {
    const plan = planSettings(fx('settings-v1.json'), DEFAULT_SETTINGS, V);
    const st = (k: string) => plan.entries.find((e) => e.key === k)?.status;
    expect(plan.report.errors).toEqual([]);
    expect(st('appearance.theme')).toBe('valid'); expect(st('appearance.density')).toBe('invalid'); expect(st('trash.retentionDays')).toBe('valid');
    expect(st('homepage.background')).toBe('local'); expect(st('futuro.opcaoNova')).toBe('unknown'); expect(st('__proto__.x')).toBe('rejected');
    expect(plan.impacts.map((i) => i.key)).toEqual(expect.arrayContaining(['trash.retentionDays', 'carousels.items'].filter((k) => k === 'trash.retentionDays')));
    const next = sanitizeSettings({ ...DEFAULT_SETTINGS, ...Object.fromEntries(Object.entries(settingsPatch(plan, 'keep'))) });
    expect(next.appearance.theme).toBe('light'); expect(next.appearance.density).toBe('comfortable'); expect(next.homepage.background).toBe(false);
  });
  it('HTML v1: hierarquia, entidades, metadados do Fenix, descrição e URL insegura', () => {
    const p = parseNetscapeHtml(fx('bookmarks-html-v1.html'), V);
    expect(p.report.errors).toEqual([]);
    expect(p.folders.map((f) => [f.name, f.parentKey === null ? null : p.folders.find((x) => x.key === f.parentKey)?.name])).toEqual([['Barra de favoritos', null], ['Docs', 'Barra de favoritos']]);
    expect(p.folders[0]).toMatchObject({ root: '1', toolbar: true });
    const vt = p.bookmarks.find((b) => b.url.includes('vitest'))!; expect(vt.title).toBe('Vitest & amigos'); expect(vt.excluded).toBe(true);
    const mdn = p.bookmarks.find((b) => b.title === 'MDN')!;
    expect(mdn).toMatchObject({ tags: ['Programação'], notes: 'nota -- com traços', description: 'Referência web' });
    expect(p.bookmarks).toHaveLength(2); expect(p.report.dropped).toBe(1);
    expect(p.tags[0].name).toBe('Programação');
  });
});

describe('recusas', () => {
  it('formato mais novo é bloqueado com mensagem; extensão mais nova é parcial', () => {
    const b = JSON.parse(fx('backup-v2.json'));
    expect(parseBackup(JSON.stringify({ ...b, formatVersion: 99 }), V).report.errors[0]).toMatch(/mais novo/);
    const p = parseBackup(JSON.stringify({ ...b, extension: { version: '9.0.0' } }), V); expect(p.report.partial).toBe(true); expect(p.report.errors).toEqual([]);
    expect(planSettings(JSON.stringify({ format: 'fenix-settings', formatVersion: 9, settings: {} }), DEFAULT_SETTINGS, V).report.errors[0]).toMatch(/mais novo/);
    expect(parseBackup('nao json', V).report.errors).toHaveLength(1);
    expect(parseBackup(JSON.stringify({ format: 'abm' }), V).report.errors[0]).toMatch(/não é um backup/);
    expect(parseNetscapeHtml('<p>oi</p>', V).report.errors).toHaveLength(1);
  });
});

describe('ida e volta (o que o Fenix exporta, ele importa)', () => {
  const folders: Folder[] = [
    { id: 'r1', name: 'Barra de favoritos', parentId: null, position: 0, chromeFolderId: '1', createdAt: 1700000000000, updatedAt: 1700000000000, metadata: {} },
    { id: 'c1', name: 'Dev <&> "x"', parentId: 'r1', position: 0, chromeFolderId: '10', excluded: true, createdAt: 1700000000000, updatedAt: 1700000000000, metadata: {} },
  ];
  const tags: Tag[] = [{ id: 't1', name: 'a--b', color: '#6ea8fe', createdAt: 1, updatedAt: 1 }, { id: 'sys', name: 'resources', color: '#a8b2c1', system: 'resources', createdAt: 1, updatedAt: 1 }];
  const bms: Bookmark[] = [{ id: 'b1', title: 'Título <b>', url: 'https://ex.com/?a=1&b=2', domain: 'ex.com', folderId: 'c1', tags: ['t1', 'sys'], description: 'd --> x', notes: 'n -->\n<script>', position: 0, createdAt: 1700000000000, updatedAt: 1700000000000, excluded: true, metadata: {} }];
  it('backup JSON', () => {
    const p = parseBackup(JSON.stringify(buildBackup({ folders, bookmarks: bms, tags, settings: DEFAULT_SETTINGS, version: V, now: 1 })), V);
    expect(p.report).toMatchObject({ errors: [], dropped: 0 }); expect(p.tags.map((t) => t.name)).toEqual(['a--b']);
    expect(p.bookmarks[0]).toMatchObject({ title: 'Título <b>', url: 'https://ex.com/?a=1&b=2', tags: ['a--b'], notes: 'n -->\n<script>', excluded: true });
  });
  it('HTML', () => {
    const html = buildNetscapeHtml({ folders, bookmarks: bms, tags, version: V });
    expect(html).not.toMatch(/<script>/); expect((html.match(/-->/g) ?? []).length).toBe((html.match(/<!--/g) ?? []).length);
    const p = parseNetscapeHtml(html, V);
    expect(p.report.errors).toEqual([]); expect(p.folders.map((f) => f.name)).toEqual(['Barra de favoritos', 'Dev <&> "x"']); expect(p.folders[1].excluded).toBe(true);
    expect(p.bookmarks[0]).toMatchObject({ title: 'Título <b>', url: 'https://ex.com/?a=1&b=2', tags: ['a--b'], notes: 'n -->\n<script>', description: 'd --> x', excluded: true });
  });
  it('configurações: não exporta o que é local ao dispositivo e preserva desconhecidas', () => {
    const f = buildSettingsFile({ ...DEFAULT_SETTINGS, homepage: { ...DEFAULT_SETTINGS.homepage, background: true } }, V, 1, { 'futuro.x': 5 }) as { settings: Record<string, unknown> };
    expect('homepage.background' in f.settings).toBe(false); expect(f.settings['futuro.x']).toBe(5); expect(f.settings['appearance.theme']).toBe('dark');
    const plan = planSettings(JSON.stringify(f), DEFAULT_SETTINGS, V);
    expect(plan.report.errors).toEqual([]); expect(plan.entries.filter((e) => e.status === 'invalid')).toEqual([]); expect(plan.missing).toEqual([]);
  });
});
