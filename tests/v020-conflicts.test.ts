import { beforeEach, describe, expect, it } from 'vitest';
import { deleteDatabase } from '@/database/db';
import type { Bookmark, FolderNode } from '@/core/types';
import { call, makeRuntime } from './helpers/env';
import { flush } from './helpers/fake-chrome';

beforeEach(async () => { await deleteDatabase(); });
const find = (nodes: FolderNode[], name: string): FolderNode | undefined => { for (const n of nodes) { if (n.name === name) return n; const c = find(n.children, name); if (c) return c; } return undefined; };
const B = (id: string) => ({ kind: 'bookmark' as const, id });
const F = (id: string) => ({ kind: 'folder' as const, id });
type Conf = { name: string; withinBatch: boolean; canReplace: boolean; existing: { name: string } | null };

async function setup() {
  const ctx = await makeRuntime(); await ctx.rt.boot(); const rt = ctx.rt;
  const tree = () => call<FolderNode[]>(rt, 'folders.tree');
  const bar = find(await tree(), 'Barra de favoritos') as FolderNode; const outros = find(await tree(), 'Outros favoritos') as FolderNode;
  const folder = async (name: string, parentId: string) => (await call<{ id: string }>(rt, 'folders.create', name, parentId)).id;
  const bm = async (title: string, url: string, folderId: string) => (await call<Bookmark>(rt, 'bookmarks.create', { title, url, folderId })).id;
  const kids = async (id: string) => { await flush(20); return call<Bookmark[]>(rt, 'bookmarks.inFolder', id); };
  const subs = async (id: string) => { await flush(20); const walk = (ns: FolderNode[]): FolderNode | undefined => { for (const n of ns) { if (n.id === id) return n; const c = walk(n.children); if (c) return c; } return undefined; }; return (walk(await tree())?.children ?? []).map((c) => c.name); };
  const trash = async () => (await call<Array<{ id: string }>>(rt, 'trash.list'));
  return { ...ctx, rt, bar, outros, folder, bm, kids, subs, trash, tree };
}

describe('mover/copiar: itens que já existem no destino', () => {
  it('pastas: o conflito é o NOME; manter os dois, não copiar e substituir', async () => {
    const { rt, bar, outros, folder, bm, subs, trash } = await setup();
    const src = await folder('Livros', bar.id); await bm('Novo', 'https://novo.test/', src);
    const old = await folder('Livros', outros.id); await bm('Velho', 'https://velho.test/', old); await folder('Outra', outros.id);
    const c = await call<Conf[]>(rt, 'items.conflicts', [F(src)], outros.id);
    expect(c).toHaveLength(1); expect(c[0]).toMatchObject({ name: 'Livros', withinBatch: false, canReplace: true });
    await call(rt, 'items.copy', [F(src)], outros.id, undefined, 'skip'); expect(await subs(outros.id)).toEqual(['Livros', 'Outra']);
    await call(rt, 'items.copy', [F(src)], outros.id, undefined, 'both'); expect((await subs(outros.id)).filter((n) => n === 'Livros')).toHaveLength(2);
    expect(await trash()).toHaveLength(0);
    const r = await call<{ trashed: string[]; created: unknown[] }>(rt, 'items.copy', [F(src)], outros.id, undefined, 'replace');
    expect(r.created).toHaveLength(1); expect(r.trashed).toHaveLength(1);
    expect((await trash()).length).toBe(1);
  });

  it('pasta substituída: a nova ocupa o lugar da antiga, mantém o nome e a antiga vai para a lixeira (mesmo com a lixeira desligada)', async () => {
    const { rt, bar, outros, folder, bm, tree, trash } = await setup();
    await call(rt, 'settings.update', { trash: { enabled: false } });
    const src = await folder('Livros', bar.id); await bm('Novo', 'https://novo.test/', src);
    await folder('A', outros.id); const old = await folder('Livros', outros.id); await bm('Velho', 'https://velho.test/', old); await folder('Z', outros.id);
    await call(rt, 'items.move', [F(src)], outros.id, undefined, 'replace'); await flush(30);
    const o = find(await tree(), 'Outros favoritos') as FolderNode;
    expect(o.children.map((n) => n.name)).toEqual(['A', 'Livros', 'Z']);
    expect(o.children[1].id).toBe(src);
    expect((await call<Bookmark[]>(rt, 'bookmarks.inFolder', src)).map((b) => b.title)).toEqual(['Novo']);
    expect(await trash()).toHaveLength(1);
  });

  it('favoritos: conflito só com a MESMA URL e o MESMO título', async () => {
    const { rt, bar, outros, bm, kids, trash } = await setup();
    const a = await bm('Site', 'https://s.test/a', bar.id); const b = await bm('Outro título', 'https://s.test/a', bar.id); const c = await bm('Site', 'https://s.test/b', bar.id);
    await bm('Site', 'https://s.test/a', outros.id);
    const conf = await call<Conf[]>(rt, 'items.conflicts', [B(a), B(b), B(c)], outros.id);
    expect(conf.map((x) => x.name)).toEqual(['Site']);
    await call(rt, 'items.copy', [B(a), B(b), B(c)], outros.id, undefined, 'skip');
    expect((await kids(outros.id)).map((x) => x.title).filter((t) => t !== 'GitHub').sort()).toEqual(['Outro título', 'Site', 'Site']);
    expect(await trash()).toHaveLength(0);
    const r = await call<{ trashed: string[] }>(rt, 'items.move', [B(a)], outros.id, undefined, 'replace');
    expect(r.trashed).toHaveLength(1);
    expect((await kids(outros.id)).filter((x) => x.url === 'https://s.test/a' && x.title === 'Site')).toHaveLength(1);
  });

  it('repetidos entre os próprios itens: pular mantém o primeiro; substituir fica só o último; manter os dois mantém tudo', async () => {
    const { rt, bar, outros, folder, bm, subs } = await setup();
    const p1 = await folder('P1', bar.id), p2 = await folder('P2', bar.id);
    const x1 = await folder('X', p1), x2 = await folder('X', p2); await bm('do-1', 'https://um.test/', x1); await bm('do-2', 'https://dois.test/', x2);
    const d1 = await folder('Dest', outros.id);
    const c = await call<Conf[]>(rt, 'items.conflicts', [F(x1), F(x2)], d1);
    expect(c).toHaveLength(1); expect(c[0].withinBatch).toBe(true);
    await call(rt, 'items.copy', [F(x1), F(x2)], d1, undefined, 'skip'); expect(await subs(d1)).toEqual(['X']);
    const d2 = await folder('Dest2', outros.id);
    await call(rt, 'items.copy', [F(x1), F(x2)], d2, undefined, 'replace'); expect(await subs(d2)).toEqual(['X']);
    const d3 = await folder('Dest3', outros.id);
    await call(rt, 'items.copy', [F(x1), F(x2)], d3, undefined, 'both'); expect(await subs(d3)).toEqual(['X', 'X']);
  });

  it('copiar para a mesma pasta continua numerando (sem conflito)', async () => {
    const { rt, bar, folder, subs } = await setup();
    const a = await folder('Livros', bar.id);
    expect(await call(rt, 'items.conflicts', [F(a)], bar.id)).toEqual([]);
    await call(rt, 'items.copy', [F(a)], bar.id); expect(await subs(bar.id)).toContain('Livros (2)');
  });

  it('não substitui uma pasta que contém o próprio item', async () => {
    const { rt, bar, folder, subs } = await setup();
    const outer = await folder('Duplo', bar.id); const inner = await folder('Duplo', outer);
    const c = await call<Conf[]>(rt, 'items.conflicts', [F(inner)], bar.id);
    expect(c).toHaveLength(1); expect(c[0].canReplace).toBe(false);
    await expect(call(rt, 'items.move', [F(inner)], bar.id, undefined, 'replace')).rejects.toMatchObject({ code: 'INVALID' });
    expect(await subs(bar.id)).toContain('Duplo');
  });

  it('sem escolha informada o comportamento antigo é mantido (manter os dois)', async () => {
    const { rt, bar, outros, folder, subs } = await setup();
    const a = await folder('Z1', bar.id); await folder('Z1', outros.id);
    await call(rt, 'items.copy', [F(a)], outros.id); expect((await subs(outros.id)).filter((n) => n === 'Z1')).toHaveLength(2);
  });
});
