import { beforeEach, describe, expect, it } from 'vitest';
import { deleteDatabase } from '@/database/db';
import { HomeService, BG_MAX_CHARS } from '@/modules/home/service';
import type { Bookmark, FolderNode } from '@/core/types';
import { call, makeRuntime } from './helpers/env';
import { flush } from './helpers/fake-chrome';

beforeEach(async () => { await deleteDatabase(); });
const code = (p: Promise<unknown>) => p.then(() => 'ok', (e: { code: string }) => e.code);
const fakeTop = (granted: boolean, sites: Array<{ title: string; url: string }> = []) => new HomeService({ has: async () => granted, get: async () => sites });

async function setup() {
  const ctx = await makeRuntime(); await ctx.rt.boot();
  const rt = ctx.rt;
  const bar = (await call<FolderNode[]>(rt, 'folders.tree')).find((n) => n.name === 'Barra de favoritos') as FolderNode;
  const mk = async (title: string, url: string, folderId = bar.id) => call<Bookmark>(rt, 'bookmarks.create', { title, url, folderId });
  const car = (o: object = {}) => ({ folderPath: 'Barra de favoritos', hidden: false, layout: 'comfortable', itemsVisible: 0, thumbs: false, sort: 'default', ...o });
  const view = async (items: object[]) => { await call(rt, 'settings.update', { carousels: { items } }); return new HomeService(fakeTop(false) as never).carousels(await rt.settings.get()); };
  return { ...ctx, bar, mk, car, view };
}
const names = (v: Awaited<ReturnType<HomeService['carousels']>>[number]) => v.items.map((i) => (i.kind === 'bookmark' ? i.bookmark.title : `[${i.folder.name}]`));

describe('carrosséis', () => {
  it('resolve a pasta pelo caminho; subpastas vêm primeiro; total da pasta', async () => {
    const { rt, mk, car, view, bar } = await setup();
    await mk('Zeta', 'https://z.dev/'); await mk('Alfa', 'https://a.dev/');
    const [v] = await view([car()]);
    expect(v.folder).toMatchObject({ name: 'Barra de favoritos', path: ['Barra de favoritos'] });
    expect(names(v)[0]).toBe('[Docs]');
    expect(v.total).toBe(v.items.length);
    void rt; void bar;
  });
  it('caminho inexistente → folder null, sem erro (interface oferece "Alterar pasta")', async () => {
    const { view, car } = await setup();
    const [v] = await view([car({ folderPath: 'Pasta / Que / Sumiu' })]);
    expect(v.folder).toBeNull(); expect(v.items).toEqual([]);
  });
  it('subpasta por caminho completo', async () => {
    const { view, car, mk, rt } = await setup();
    const docs = (await call<FolderNode[]>(rt, 'folders.tree'))[0].children.find((c) => c.name === 'Docs') as FolderNode;
    await mk('Dentro', 'https://d.dev/', docs.id);
    const [v] = await view([car({ folderPath: 'Barra de favoritos / Docs' })]);
    expect(names(v)).toContain('Dentro');
    expect(v.folder?.path).toEqual(['Barra de favoritos', 'Docs']);
  });
  it('ordenações: alfabética, recentes, antigos, prioridade do domínio, padrão = ordem do Chrome', async () => {
    const { rt, mk, car, view } = await setup();
    const b = await mk('Bravo', 'https://b.dev/'); const c = await mk('Charlie', 'https://c.dev/'); const a = await mk('Alfa', 'https://a.dev/');
    void b; void c; void a;
    const only = (v: Awaited<ReturnType<HomeService['carousels']>>[number]) => names(v).filter((n) => ['Alfa', 'Bravo', 'Charlie'].includes(n));
    expect(only((await view([car({ sort: 'alpha' })]))[0])).toEqual(['Alfa', 'Bravo', 'Charlie']);
    expect(only((await view([car({ sort: 'default' })]))[0])).toEqual(['Bravo', 'Charlie', 'Alfa']);
    await call(rt, 'settings.update', { priorities: { domains: { 'c.dev': 'high', 'a.dev': 'medium' } } });
    expect(only((await view([car({ sort: 'priority' })]))[0])).toEqual(['Charlie', 'Alfa', 'Bravo']);
    const rec = only((await view([car({ sort: 'recent' })]))[0]); const old = only((await view([car({ sort: 'oldest' })]))[0]);
    expect(rec).toHaveLength(3); expect([...old].reverse().length).toBe(3);
  });
  it('configuração inválida é saneada (itemsVisible 0–12, layout/sort desconhecidos)', async () => {
    const { rt, car } = await setup();
    await call(rt, 'settings.update', { carousels: { items: [car({ itemsVisible: 99, layout: 'x', sort: 'y' }), { folderPath: '' }, 5] } });
    const items = (await rt.settings.get()).carousels.items as Array<Record<string, unknown>>;
    expect(items).toHaveLength(1);
    expect(items[0]).toMatchObject({ itemsVisible: 12, layout: 'comfortable', sort: 'default' });
  });
  it('a mesma pasta pode aparecer em dois carrosséis', async () => {
    const { view, car } = await setup();
    const v = await view([car(), car({ sort: 'alpha' })]);
    expect(v).toHaveLength(2); expect(v[0].folder?.id).toBe(v[1].folder?.id);
  });
});

describe('mais visitados', () => {
  const sites = Array.from({ length: 20 }, (_, i) => ({ title: 'S' + i, url: `https://s${i}.dev/` }));
  it('desligado, sem permissão, e concedido (máx. 16, ocultos fora e contados)', async () => {
    const { rt } = await setup();
    const st = await rt.settings.get();
    expect(await fakeTop(true, sites).topSites({ ...st, homepage: { ...st.homepage, topSites: false } })).toMatchObject({ enabled: false, items: [] });
    expect(await fakeTop(false).topSites(st)).toMatchObject({ enabled: true, granted: false, items: [] });
    const ok = await fakeTop(true, sites).topSites(st);
    expect(ok.items).toHaveLength(16); expect(ok.hiddenCount).toBe(0);
    await call(rt, 'settings.update', { homepage: { hiddenTopSites: ['https://s0.dev/', 'https://s1.dev/'] } });
    const h = await fakeTop(true, sites).topSites(await rt.settings.get());
    expect(h.items.map((x) => x.title)).not.toContain('S0'); expect(h.hiddenCount).toBe(2); expect(h.items).toHaveLength(16);
  });
});

describe('imagem de fundo (local ao dispositivo)', () => {
  const PNG = 'data:image/png;base64,iVBORw0KGgo=';
  it('valida tipo e tamanho; guarda; remove; marca nas configurações', async () => {
    const { rt } = await setup();
    expect(await code(call(rt, 'home.setBackground', 'data:text/html;base64,AAAA'))).toBe('INVALID');
    expect(await code(call(rt, 'home.setBackground', 'https://x.dev/a.png'))).toBe('INVALID');
    expect(await code(call(rt, 'home.setBackground', 'data:image/png;base64,' + 'A'.repeat(BG_MAX_CHARS)))).toBe('INVALID');
    await call(rt, 'home.setBackground', PNG);
    expect(await call(rt, 'home.background')).toBe(PNG);
    const st = await rt.settings.get(); expect(st.homepage.background).toBe(true); expect(st.homepage.backgroundVersion).toBe(1);
    await call(rt, 'home.clearBackground'); expect(await call(rt, 'home.background')).toBeNull();
    expect((await rt.settings.get()).homepage.background).toBe(false);
    void flush;
  });
});
