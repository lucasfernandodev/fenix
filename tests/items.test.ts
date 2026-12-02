import { beforeEach, describe, expect, it } from 'vitest';
import { deleteDatabase } from '@/database/db';
import type { Bookmark, Folder, FolderNode, Tag } from '@/core/types';
import { call, makeRuntime } from './helpers/env';
import { flush } from './helpers/fake-chrome';

beforeEach(async () => { await deleteDatabase(); });
const find = (nodes: FolderNode[], name: string): FolderNode | undefined => { for (const n of nodes) { if (n.name === name) return n; const c = find(n.children, name); if (c) return c; } return undefined; };
const code = (p: Promise<unknown>) => p.then(() => 'ok', (e: { code: string }) => e.code);
const B = (id: string) => ({ kind: 'bookmark' as const, id });
const F = (id: string) => ({ kind: 'folder' as const, id });

async function setup() {
  const ctx = await makeRuntime(); await ctx.rt.boot();
  const rt = ctx.rt;
  const bar = find(await call<FolderNode[]>(rt, 'folders.tree'), 'Barra de favoritos') as FolderNode;
  // 6 favoritos extras para reordenar: P0..P5 depois dos existentes
  for (let i = 0; i < 6; i++) await call(rt, 'bookmarks.create', { title: 'P' + i, url: `https://p.com/${i}`, folderId: bar.id });
  const titles = async () => (await call<Bookmark[]>(rt, 'bookmarks.inFolder', bar.id)).map((b) => b.title);
  const by = async (t: string) => (await call<Bookmark[]>(rt, 'bookmarks.inFolder', bar.id)).find((b) => b.title === t) as Bookmark;
  return { ...ctx, bar, titles, by };
}

describe('items.move: reordenar (posição final) e semântica do Chrome', () => {
  it('um item para trás e para frente cai exatamente na posição pedida', async () => {
    const { rt, bar, titles, by } = await setup();
    const base = await titles(); // Exemplo, MDN?, ... P0..P5 (a pasta Docs não entra na lista de favoritos)
    const nat = async () => (await call<Bookmark[]>(rt, 'bookmarks.inFolder', bar.id)).map((b) => b.position);
    const p0 = await by('P0');
    await call(rt, 'items.move', [B(p0.id)], bar.id, p0.position + 3); // para frente (posição final = índice nativo + 3)
    await flush(20);
    expect((await by('P0')).position).toBe(p0.position + 3);
    expect(new Set(await nat()).size).toBe(base.length);
    await call(rt, 'items.move', [B((await by('P0')).id)], bar.id, 0); // para o início
    await flush(20);
    expect((await by('P0')).position).toBe(0);
  });
  it('vários itens mantêm a ordem relativa e a posição inicial pedida', async () => {
    const { rt, bar, by } = await setup();
    const ids = [(await by('P1')).id, (await by('P3')).id, (await by('P2')).id];
    await call(rt, 'items.move', ids.map(B), bar.id, 0);
    await flush(20);
    const first = (await call<Bookmark[]>(rt, 'bookmarks.inFolder', bar.id)).slice(0, 3).map((b) => b.title);
    expect(first).toEqual(['P1', 'P3', 'P2']);
  });
  it('desfazer (posição original, ordem crescente) restaura a ordem inteira', async () => {
    const { rt, bar, titles } = await setup();
    const before = await titles();
    const list = await call<Bookmark[]>(rt, 'bookmarks.inFolder', bar.id);
    const pick = list.filter((b) => ['P1', 'P2', 'P4'].includes(b.title));
    const r = await call<{ moved: Array<{ kind: 'bookmark'; id: string; from: { folderId: string; position: number } }> }>(rt, 'items.move', pick.map((b) => B(b.id)), bar.id, 0);
    await flush(20);
    await call(rt, 'items.restore', r.moved);
    await flush(20);
    expect(await titles()).toEqual(before);
  });
  it('mover entre pastas, misturando pasta e favorito; soltar na própria pasta sem índice não faz nada', async () => {
    const { rt, bar, fake } = await setup();
    const tree = await call<FolderNode[]>(rt, 'folders.tree');
    const docs = find(tree, 'Docs') as FolderNode; const outros = find(tree, 'Outros favoritos') as FolderNode;
    const b = (await call<Bookmark[]>(rt, 'bookmarks.inFolder', bar.id))[0];
    fake.calls.length = 0;
    expect(((await call<{ moved: unknown[] }>(rt, 'items.move', [B(b.id)], bar.id)).moved)).toHaveLength(0);
    expect(fake.calls).toEqual([]);
    await call(rt, 'items.move', [B(b.id), F(docs.id)], outros.id);
    await flush(20);
    expect((await call<Bookmark[]>(rt, 'bookmarks.inFolder', outros.id)).some((x) => x.id === b.id)).toBe(true);
    expect(find(await call<FolderNode[]>(rt, 'folders.tree'), 'Docs')?.parentId).toBe(outros.id);
  });
  it('recusa ciclo e pasta de topo; entradas inválidas', async () => {
    const { rt, bar } = await setup();
    const docs = find(await call<FolderNode[]>(rt, 'folders.tree'), 'Docs') as FolderNode;
    expect(await code(call(rt, 'items.move', [F(bar.id)], docs.id))).toBe('INVALID');
    expect(await code(call(rt, 'items.move', [F(docs.id)], docs.id))).toBe('INVALID');
    expect(await code(call(rt, 'items.move', [], docs.id))).toBe('INVALID');
    expect(await code(call(rt, 'items.move', [{ kind: 'x', id: '1' }], docs.id))).toBe('INVALID');
    expect(await code(call(rt, 'items.move', [B('nada')], 'nada'))).toBe('NOT_FOUND');
  });
});

describe('items.restore entre pastas', () => {
  it('devolve favorito e pasta à pasta e à posição de origem', async () => {
    const { rt, bar, titles } = await setup();
    const tree = await call<FolderNode[]>(rt, 'folders.tree');
    const docs = find(tree, 'Docs') as FolderNode; const outros = find(tree, 'Outros favoritos') as FolderNode;
    const before = await titles(); const docsPos = docs.position;
    const list = await call<Bookmark[]>(rt, 'bookmarks.inFolder', bar.id);
    const r = await call<{ moved: never[] }>(rt, 'items.move', [B(list[2].id), F(docs.id), B(list[4].id)], outros.id);
    await call(rt, 'items.restore', r.moved);
    await flush(20);
    expect(await titles()).toEqual(before);
    expect(find(await call<FolderNode[]>(rt, 'folders.tree'), 'Docs')).toMatchObject({ parentId: bar.id, position: docsPos });
  });
});

describe('items.copy', () => {
  it('copia favorito com tags/notas/excluded, novo id, e no Chrome também', async () => {
    const { rt, bar, fake } = await setup();
    const outros = find(await call<FolderNode[]>(rt, 'folders.tree'), 'Outros favoritos') as FolderNode;
    const t = await call<Tag>(rt, 'tags.create', 'c');
    const src = (await call<Bookmark[]>(rt, 'bookmarks.inFolder', bar.id))[0];
    await call(rt, 'bookmarks.update', src.id, { notes: 'n', tags: [t.id], excluded: true });
    const r = await call<{ created: Array<{ kind: string; id: string }> }>(rt, 'items.copy', [B(src.id)], outros.id);
    await flush(20);
    expect(r.created).toHaveLength(1);
    const copy = (await call<Bookmark[]>(rt, 'bookmarks.inFolder', outros.id)).find((b) => b.id === r.created[0].id) as Bookmark;
    expect(copy).toMatchObject({ title: src.title, url: src.url, notes: 'n', tags: [t.id], excluded: true });
    expect(copy.id).not.toBe(src.id);
    expect(copy.chromeBookmarkId).not.toBe(src.chromeBookmarkId);
    expect(fake.has(copy.chromeBookmarkId as string)).toBe(true);
    expect((await call<Bookmark>(rt, 'bookmarks.get', src.id)).folderId).toBe(bar.id); // original intacto
  });
  it('copiar para a mesma pasta numera "(2)", "(3)"', async () => {
    const { rt, bar, by } = await setup();
    const src = await by('P0');
    await call(rt, 'items.copy', [B(src.id)], bar.id); await call(rt, 'items.copy', [B(src.id)], bar.id);
    await flush(20);
    const titles = (await call<Bookmark[]>(rt, 'bookmarks.inFolder', bar.id)).map((b) => b.title);
    expect(titles).toContain('P0 (2)'); expect(titles).toContain('P0 (3)');
  });
  it('copia pasta com a subárvore (pastas e favoritos) e recusa copiar para dentro de si', async () => {
    const { rt, bar } = await setup();
    const tree = await call<FolderNode[]>(rt, 'folders.tree');
    const docs = find(tree, 'Docs') as FolderNode; const outros = find(tree, 'Outros favoritos') as FolderNode;
    await call(rt, 'folders.create', 'Fundo', docs.id);
    const r = await call<{ created: Array<{ kind: string; id: string }> }>(rt, 'items.copy', [F(docs.id)], outros.id);
    await flush(20);
    const t2 = await call<FolderNode[]>(rt, 'folders.tree');
    const copyNode = find([find(t2, 'Outros favoritos') as FolderNode], 'Docs') as FolderNode;
    expect(copyNode.id).toBe(r.created[0].id);
    expect(copyNode.children.map((c) => c.name)).toEqual(['Fundo']);
    expect((await call<Bookmark[]>(rt, 'bookmarks.inFolder', copyNode.id)).map((b) => b.title)).toEqual(['MDN']);
    expect((find(t2, 'Docs') as FolderNode).id).toBe(docs.id);
    expect(await code(call(rt, 'items.copy', [F(docs.id)], copyNode.children[0].id))).toBe('OK'.toLowerCase() === 'x' ? 'ok' : 'ok'); // copiar para subpasta de OUTRA pasta é permitido
    expect(await code(call(rt, 'items.copy', [F(docs.id)], docs.id))).toBe('INVALID');
    void bar;
  });
});

describe('bookmarks.find', () => {
  it('por tag e por texto', async () => {
    const { rt, by } = await setup();
    const t = await call<Tag>(rt, 'tags.create', 'busca');
    await call(rt, 'tags.apply', [(await by('P1')).id, (await by('P2')).id], [t.id]);
    expect((await call<Bookmark[]>(rt, 'bookmarks.find', { tagId: t.id })).map((b) => b.title)).toEqual(['P1', 'P2']);
    expect((await call<Bookmark[]>(rt, 'bookmarks.find', { query: 'p.com/3' })).map((b) => b.title)).toEqual(['P3']);
    expect(await call<Bookmark[]>(rt, 'bookmarks.find', { query: 'zzz' })).toEqual([]);
  });
});
void ({} as Folder);

describe('contagem de favoritos da pasta', () => {
  it('totalCount inclui as subpastas em qualquer profundidade; bookmarkCount só a própria', async () => {
    const { rt, bar } = await setup();
    const docs = find(await call<FolderNode[]>(rt, 'folders.tree'), 'Docs') as FolderNode;
    const sub = await call<{ id: string }>(rt, 'folders.create', 'Sub', docs.id);
    const sub2 = await call<{ id: string }>(rt, 'folders.create', 'Sub2', sub.id);
    await call(rt, 'bookmarks.create', { title: 'x', url: 'https://x.com/', folderId: sub2.id });
    await call(rt, 'bookmarks.create', { title: 'y', url: 'https://y.com/', folderId: sub.id });
    const t = await call<FolderNode[]>(rt, 'folders.tree');
    const d = find(t, 'Docs') as FolderNode;
    expect(d.bookmarkCount).toBe(1);
    expect(d.totalCount).toBe(3);
    expect((find(t, 'Sub') as FolderNode).totalCount).toBe(2);
    expect((find(t, 'Barra de favoritos') as FolderNode).totalCount).toBe((find(t, 'Barra de favoritos') as FolderNode).bookmarkCount + 3);
    void bar;
  });
});
