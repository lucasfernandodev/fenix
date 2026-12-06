import { describe, it, expect, vi } from 'vitest';
import type { Fetcher } from '@/modules/checks/links';
import type { ThumbJob, ThumbPlan } from '@/modules/thumbs/service';
import type { Suggestions } from '@/modules/popup/service';
import { PageMenu, MAX_ITEMS, PAGE_MENU } from '@/background/page-menu';
import { persistenceMessage } from '@/ui-core/persistence';
import { bm, call, folder, makeRuntime } from './helpers/env';

describe('menu do botão direito (PageMenu)', () => {
  const mk = (items: Array<{ id: string; title: string; url: string }>) => {
    const created: Array<Record<string, unknown>> = []; const calls: string[] = [];
    const pm = new PageMenu({
      menus: { removeAll: async () => undefined, create: (o) => { created.push(o as never); }, update: async () => undefined },
      byDomain: async () => items,
      openPopup: async () => { calls.push('popup'); }, openUrl: async (u) => { calls.push('url:' + u); }, openApp: async (h) => { calls.push('app:' + (h ?? '')); },
    });
    return { pm, created, calls };
  };
  it('3 funções com emoji; o item de domínio traz o nome do domínio e a quantidade', async () => {
    const { pm, created } = mk([{ id: '1', title: 'A', url: 'https://www.google.com/a' }, { id: '2', title: 'B', url: 'https://google.com/b' }, { id: '3', title: 'C', url: 'https://google.com/c' }]);
    await pm.build('https://www.google.com/search?q=x');
    const top = created.filter((c) => !c.parentId).map((c) => c.title);
    expect(top).toEqual(['🔖 Adicionar aos favoritos', '🌐 Favoritos de google.com (3)', '⚙️ Gerenciar favoritos']);
    expect(created.filter((c) => c.parentId).map((c) => c.title)).toEqual(['🔗 A', '🔗 B', '🔗 C']);
    expect(created.every((c) => String(c.id).startsWith(PAGE_MENU))).toBe(true);
  });
  it('sem favoritos do site: mostra (0) e um item desativado; página que não é http: sem item de domínio', async () => {
    const a = mk([]); await a.pm.build('https://novo.com/');
    expect(a.created.find((c) => String(c.title).includes('(0)'))).toBeTruthy(); expect(a.created.some((c) => c.enabled === false)).toBe(true);
    const b = mk([]); await b.pm.build('chrome://extensions'); expect(b.created.map((c) => c.title)).toEqual(['🔖 Adicionar aos favoritos', '⚙️ Gerenciar favoritos']);
  });
  it('limita a lista e avisa quantos faltam', async () => {
    const many = Array.from({ length: MAX_ITEMS + 5 }, (_, i) => ({ id: String(i), title: 'T' + i, url: `https://a.com/${i}` }));
    const { pm, created } = mk(many); await pm.build('https://a.com/');
    expect(created.filter((c) => c.parentId).length).toBe(MAX_ITEMS + 1); expect(String(created.at(-2)?.title)).toContain('e mais 5');
  });
  it('cliques: adicionar abre o popup, favorito abre o endereço, gerenciar abre a Homepage; ids alheios são ignorados', async () => {
    const { pm, created, calls } = mk([{ id: '7', title: 'X', url: 'https://x.com/p' }]); await pm.build('https://x.com/');
    const id = (t: string) => String(created.find((c) => String(c.title).includes(t))?.id);
    expect(await pm.onClick(id('Adicionar'), { id: 5, windowId: 1 })).toBe(true); expect(await pm.onClick(id('🔗'))).toBe(true); expect(await pm.onClick(id('Gerenciar'))).toBe(true);
    expect(calls).toEqual(['popup', 'url:https://x.com/p', 'app:']);
    expect(await pm.onClick('grp-root')).toBe(false);
  });
});

describe('popup: sugestões e domínio', () => {
  it('conta favoritos do domínio e devolve o favorito exato; domainBookmarks lista só o domínio', async () => {
    const { rt } = await makeRuntime({ tree: [folder('0', '', [folder('1', 'Barra', [bm('a', 'A', 'https://site.com/1'), bm('b', 'B', 'https://www.site.com/2'), bm('c', 'C', 'https://outro.com/')])])] });
    const s = await call<Suggestions>(rt, 'popup.suggest', 'https://site.com/1?utm_source=x');
    expect(s.domainCount).toBe(2); expect(s.exact?.title).toBe('A');
    expect((await call<Suggestions>(rt, 'popup.suggest', 'https://novo.com/')).domainCount).toBe(0);
    expect((await call<Array<{ title: string }>>(rt, 'popup.domainBookmarks', 'www.site.com')).map((x) => x.title).sort()).toEqual(['A', 'B']);
    expect(await call(rt, 'popup.domainBookmarks', '')).toEqual([]);
  });
});

describe('miniaturas: pular duplicados', () => {
  const html = '<html><head><meta property="og:image" content="/i.png"></head></html>';
  let hits = 0;
  const fetcher = (async (u: string) => { if (u.endsWith('.png')) return new Response(new Uint8Array(200).fill(7), { status: 200, headers: { 'content-type': 'image/png' } }); hits++; return new Response(html, { status: 200, headers: { 'content-type': 'text/html' } }); }) as Fetcher;
  const enc = vi.fn(async (b: Blob) => ({ blob: new Blob([new Uint8Array(Math.min(50, b.size))], { type: 'image/webp' }), width: 320, height: 200 }));
  const TREE = [folder('0', '', [folder('1', 'Barra', [bm('a', 'A', 'https://dup.com/p'), bm('b', 'B', 'https://www.dup.com/p/#x'), bm('c', 'C', 'https://dup.com/p?utm_source=z'), bm('d', 'D', 'https://uni.com/')])])];
  const wait = async (rt: Parameters<typeof call>[0]) => { for (let i = 0; i < 300; i++) { const s = await call<ThumbJob>(rt, 'thumbs.jobStatus'); if (!s.running && s.startedAt) return s; await new Promise((x) => setTimeout(x, 10)); } throw new Error('timeout'); };
  it('plano conta repetidos; com a opção ligada (padrão) baixa 1 vez por endereço e mostra quantos ignorou', async () => {
    const { rt } = await makeRuntime({ tree: TREE, fetcher, encoder: enc, hasHostAccess: async () => true });
    const id = (await call<Array<{ id: string; name: string }>>(rt, 'folders.tree'))[0].id;
    const plan = await call<ThumbPlan>(rt, 'thumbs.plan', { folderId: id }); expect(plan.total).toBe(2); expect(plan.duplicates).toBe(2);
    hits = 0; await call(rt, 'thumbs.start', { folderId: id, mode: 'og', redo: 'missing' }); const j = await wait(rt);
    expect(j.total).toBe(2); expect(j.skippedDuplicates).toBe(2); expect(j.skipped).toBe(2); expect(hits).toBe(2);
    const imgs = await call<Record<string, string>>(rt, 'thumbs.images', ['https://dup.com/p', 'https://www.dup.com/p/#x', 'https://dup.com/p?utm_source=z']);
    expect(Object.keys(imgs)).toHaveLength(3); expect(new Set(Object.values(imgs)).size).toBe(1); // compartilham a mesma imagem
  });
  it('um dos repetidos já tem miniatura: os outros usam essa, sem baixar de novo', async () => {
    const { rt } = await makeRuntime({ tree: TREE, fetcher, encoder: enc, hasHostAccess: async () => true });
    const id = (await call<Array<{ id: string }>>(rt, 'folders.tree'))[0].id;
    await call(rt, 'thumbs.start', { urls: ['https://dup.com/p'], mode: 'og', redo: 'missing' }); await wait(rt);
    hits = 0; await call(rt, 'thumbs.start', { folderId: id, mode: 'og', redo: 'missing' }); const j = await wait(rt);
    expect(j.total).toBe(1); expect(hits).toBe(1); // só uni.com
    expect(Object.keys(await call(rt, 'thumbs.images', ['https://www.dup.com/p/#x']))).toHaveLength(1);
  });
  it('desligado: cada repetido é processado', async () => {
    const { rt } = await makeRuntime({ tree: TREE, fetcher, encoder: enc, hasHostAccess: async () => true });
    const id = (await call<Array<{ id: string }>>(rt, 'folders.tree'))[0].id;
    hits = 0; await call(rt, 'thumbs.start', { folderId: id, mode: 'og', redo: 'all', skipDuplicates: false }); const j = await wait(rt);
    expect(j.total).toBe(4); expect(j.skippedDuplicates).toBe(0); expect(hits).toBe(4);
  });
});

describe('persistência', () => {
  it('mensagens: concedida, indisponível e negada (com e sem armazenamento ilimitado)', () => {
    expect(persistenceMessage(true, true).kind).toBe('success');
    expect(persistenceMessage(null, true).text).toContain('não oferece');
    const d = persistenceMessage(false, true); expect(d.kind).toBe('info'); expect(d.text).toContain('não faz pergunta nenhuma'); expect(d.text).toContain('ilimitado');
    expect(persistenceMessage(false, false).text).toContain('não está ativa');
  });
});
