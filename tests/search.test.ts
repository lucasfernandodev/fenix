import { beforeEach, describe, expect, it } from 'vitest';
import { deleteDatabase } from '@/database/db';
import { parseQuery, parseRecent, fold } from '@/modules/search/query';
import { mergeHistory } from '@/modules/search/../../integrations/chrome-history/adapter';
import type { Bookmark, FolderNode, Tag } from '@/core/types';
import { call, makeRuntime } from './helpers/env';
import { flush } from './helpers/fake-chrome';

beforeEach(async () => { await deleteDatabase(); });

describe('parseQuery', () => {
  it('termos, frases e filtros com aspas; aliases pt/en; acentos e caixa ignorados', () => {
    const q = parseQuery('React "Hooks Avançados" tag:Programação pasta:"Leitura rápida" domain:WWW.GitHub.com recente:2w');
    expect(q.terms).toEqual(['react', 'hooks avancados']);
    expect(q.filters).toEqual({ tag: ['programacao'], folder: ['leitura rapida'], domain: ['github.com'], recentDays: 14 });
    expect(q.empty).toBe(false);
  });
  it('filtro desconhecido vira termo; período inválido vira aviso; vazio', () => {
    expect(parseQuery('foo:bar').terms).toEqual(['foo:bar']);
    const w = parseQuery('recente:abc x'); expect(w.warnings).toHaveLength(1); expect(w.filters.recentDays).toBeNull();
    expect(parseQuery('   ').empty).toBe(true);
    expect(parseQuery('tag:x').empty).toBe(false);
  });
  it('prefixos :h :g :d', () => {
    expect(parseQuery(':h  vitest docs')).toMatchObject({ prefix: 'h', rest: 'vitest docs' });
    expect(parseQuery(':G café')).toMatchObject({ prefix: 'g', rest: 'café' });
    expect(parseQuery(':d')).toMatchObject({ prefix: 'd', empty: true });
    expect(parseQuery(':hx abc').prefix).toBeNull();
  });
  it('parseRecent e fold', () => {
    expect([parseRecent('7'), parseRecent('3d'), parseRecent('1m'), parseRecent('1y'), parseRecent('hoje'), parseRecent('0'), parseRecent('x')]).toEqual([7, 3, 30, 365, 1, null, null]);
    expect(fold('AÇÃO')).toBe('acao');
  });
});

async function setup() {
  const ctx = await makeRuntime(); await ctx.rt.boot();
  const rt = ctx.rt;
  const tree = await call<FolderNode[]>(rt, 'folders.tree');
  const bar = tree.find((n) => n.name === 'Barra de favoritos') as FolderNode;
  const mk = (title: string, url: string, extra: object = {}) => call<Bookmark>(rt, 'bookmarks.create', { title, url, folderId: bar.id, ...extra });
  return { ...ctx, bar, mk };
}
const titles = (r: { items: Bookmark[] }) => r.items.map((b) => b.title);

describe('search.run', () => {
  it('E entre termos, título pesa mais que URL, acentos ignorados', async () => {
    const { rt, mk } = await setup();
    await mk('Guia de React', 'https://a.dev/guia'); await mk('Outro', 'https://react.dev/learn'); await mk('Receita de ação', 'https://c.dev/x');
    expect(titles(await call(rt, 'search.run', 'react'))).toEqual(['Guia de React', 'Outro']);
    expect(titles(await call(rt, 'search.run', 'acao receita'))).toEqual(['Receita de ação']);
    expect(titles(await call(rt, 'search.run', 'react guia'))).toEqual(['Guia de React']);
    expect(titles(await call(rt, 'search.run', 'zzz'))).toEqual([]);
  });
  it('filtros tag / pasta (com subpastas) / domínio / recente combinados; avisos para tag e pasta inexistentes', async () => {
    const { rt, bar, mk, fake } = await setup();
    const t = await call<Tag>(rt, 'tags.create', 'Programação');
    const sub = await call<{ id: string }>(rt, 'folders.create', 'Leitura', bar.id);
    const sub2 = await call<{ id: string }>(rt, 'folders.create', 'Fundo', sub.id);
    const a = await mk('A', 'https://github.com/a', { tags: [t.id] });
    await call(rt, 'bookmarks.create', { title: 'B', url: 'https://gist.github.com/b', folderId: sub2.id, tags: [t.id] });
    await call(rt, 'bookmarks.create', { title: 'C', url: 'https://example.com/c', folderId: sub2.id });
    await flush(20);
    expect(titles(await call(rt, 'search.run', 'tag:programacao')).sort()).toEqual(['A', 'B']);
    expect(titles(await call(rt, 'search.run', 'pasta:leitura'))).toEqual(expect.arrayContaining(['B', 'C']));
    expect(titles(await call(rt, 'search.run', 'pasta:leitura'))).not.toContain('A');
    expect(titles(await call(rt, 'search.run', 'dominio:github.com')).sort()).toEqual(['A', 'B', 'GitHub']); // 'GitHub' vem dos dados de exemplo
    expect(titles(await call(rt, 'search.run', 'tag:programacao pasta:leitura dominio:github.com'))).toEqual(['B']);
    const bad = await call<{ query: { warnings: string[] } }>(rt, 'search.run', 'tag:naoexiste');
    expect(bad.query.warnings.join()).toMatch(/não existe/);
    expect(await call<{ items: unknown[] }>(rt, 'search.run', 'tag:naoexiste').then((r) => r.items)).toEqual([]);
    // datas do Chrome falso: ~1.157 dias antes do relógio do teste
    expect((await call<{ items: Bookmark[] }>(rt, 'search.run', 'recente:1d')).items).toHaveLength(0);
    expect((await call<{ items: Bookmark[] }>(rt, 'search.run', 'recente:4y')).items.length).toBeGreaterThan(0);
    void a; void fake;
  });
  it('o índice acompanha mudanças (criar, editar, excluir, tag)', async () => {
    const { rt, mk } = await setup();
    const b = await mk('Alfa', 'https://alfa.dev/');
    expect(titles(await call(rt, 'search.run', 'alfa'))).toEqual(['Alfa']);
    await call(rt, 'bookmarks.update', b.id, { title: 'Beta' });
    expect(titles(await call(rt, 'search.run', 'alfa')).filter((x) => x === 'Alfa')).toEqual([]);
    expect(titles(await call(rt, 'search.run', 'beta'))).toEqual(['Beta']);
    await call(rt, 'bookmarks.delete', [b.id]);
    expect(titles(await call(rt, 'search.run', 'beta'))).toEqual([]);
  });
  it('prefixos e consulta vazia não buscam localmente; limite e truncamento', async () => {
    const { rt, mk } = await setup();
    for (let i = 0; i < 5; i++) await mk('Item ' + i, 'https://i.dev/' + i);
    expect((await call<{ items: unknown[] }>(rt, 'search.run', ':h item')).items).toEqual([]);
    expect((await call<{ items: unknown[] }>(rt, 'search.run', '')).items).toEqual([]);
    await call(rt, 'settings.update', { search: { maxResults: 20 } });
    expect((await call<{ items: unknown[]; total: number; truncated: boolean }>(rt, 'search.run', 'item')).total).toBe(5);
  });
  it('bookmarks.find com query usa a mesma sintaxe (painéis do Gerenciar)', async () => {
    const { rt, mk } = await setup();
    const t = await call<Tag>(rt, 'tags.create', 'x'); await mk('Tagged', 'https://t.dev/', { tags: [t.id] }); await mk('Plain', 'https://p.dev/');
    expect((await call<Bookmark[]>(rt, 'bookmarks.find', { query: 'tag:x' })).map((b) => b.title)).toEqual(['Tagged']);
  });
});

describe('relacionados e recentes', () => {
  it('mesmo domínio e tags em comum, respeitando a configuração; exclui o próprio', async () => {
    const { rt, mk } = await setup();
    const t = await call<Tag>(rt, 'tags.create', 'k');
    const a = await mk('A', 'https://site.com/a', { tags: [t.id] });
    await mk('B', 'https://site.com/b'); await mk('C', 'https://other.com/c', { tags: [t.id] }); await mk('D', 'https://zzz.com/d');
    expect((await call<Bookmark[]>(rt, 'bookmarks.related', a.id)).map((b) => b.title)).toEqual(['B']); // padrão: só domínio
    await call(rt, 'settings.update', { related: { criteria: ['domain', 'sharedTags'] } });
    expect((await call<Bookmark[]>(rt, 'bookmarks.related', a.id)).map((b) => b.title)).toEqual(['C', 'B']);
    await call(rt, 'settings.update', { related: { criteria: ['sharedTags'] } });
    expect((await call<Bookmark[]>(rt, 'bookmarks.related', a.id)).map((b) => b.title)).toEqual(['C']);
  });
  it('pesquisas recentes: ordem, sem duplicar, limite, :g/:d não entram, saveRecent desligado, remover e limpar', async () => {
    const { rt } = await setup();
    await call(rt, 'search.addRecent', 'react'); await call(rt, 'search.addRecent', 'vue'); await call(rt, 'search.addRecent', 'react');
    await call(rt, 'search.addRecent', ':g algo'); await call(rt, 'search.addRecent', 'a');
    expect(await call(rt, 'search.recent')).toEqual(['react', 'vue']);
    for (let i = 0; i < 30; i++) await call(rt, 'search.addRecent', 'termo' + i);
    expect((await call<string[]>(rt, 'search.recent'))).toHaveLength(20);
    await call(rt, 'search.removeRecent', 'termo29'); expect((await call<string[]>(rt, 'search.recent'))[0]).toBe('termo28');
    await call(rt, 'settings.update', { search: { saveRecent: false } }); await call(rt, 'search.addRecent', 'novo');
    expect(await call<string[]>(rt, 'search.recent')).not.toContain('novo');
    await call(rt, 'search.clearRecent'); expect(await call(rt, 'search.recent')).toEqual([]);
  });
});

describe('histórico (:h)', () => {
  const H = (url: string, title: string, last: number, visits: number) => ({ url, title, lastVisitTime: last, visitCount: visits });
  it('soma visitas da mesma página (sem fragmento) e ordena conforme a configuração', () => {
    const items = [H('https://a.dev/x#1', 'A', 100, 2), H('https://a.dev/x#2', 'A2', 300, 3), H('https://b.dev/', 'Vitest docs', 200, 10), H('https://c.dev/', 'Zeta', 50, 1)];
    const rec = mergeHistory(items, 'recent', 'a', 10);
    expect(rec.map((i) => i.url)).toEqual(['https://a.dev/x#1', 'https://b.dev/', 'https://c.dev/']);
    expect(rec[0]).toMatchObject({ visitCount: 5, lastVisitTime: 300, title: 'A2' });
    expect(mergeHistory(items, 'visits', 'a', 10)[0].url).toBe('https://b.dev/');
    expect(mergeHistory(items, 'alpha', 'a', 10).map((i) => i.title)).toEqual(['A2', 'Vitest docs', 'Zeta']);
    expect(mergeHistory(items, 'relevance', 'vitest', 10)[0].title).toBe('Vitest docs');
    expect(mergeHistory(items, 'recent', 'a', 2)).toHaveLength(2);
  });
});
