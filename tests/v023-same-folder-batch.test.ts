import { beforeEach, describe, expect, it } from 'vitest';
import { deleteDatabase } from '@/database/db';
import type { Bookmark, FolderNode } from '@/core/types';
import { call, makeRuntime } from './helpers/env';
import { flush } from './helpers/fake-chrome';
import { CLIP_TTL_MS, __resetClip, clipText, isFresh, isOurs, peekClip, setClip } from '@/ui-core/item-clipboard';

beforeEach(async () => { await deleteDatabase(); __resetClip(); });
const find = (nodes: FolderNode[], name: string): FolderNode | undefined => { for (const n of nodes) { if (n.name === name) return n; const c = find(n.children, name); if (c) return c; } return undefined; };
const B = (id: string) => ({ kind: 'bookmark' as const, id });
const F = (id: string) => ({ kind: 'folder' as const, id });

async function setup() {
  const ctx = await makeRuntime(); await ctx.rt.boot(); const rt = ctx.rt;
  const tree = () => call<FolderNode[]>(rt, 'folders.tree');
  const bar = find(await tree(), 'Barra de favoritos') as FolderNode; const outros = find(await tree(), 'Outros favoritos') as FolderNode;
  const folder = async (name: string, parentId: string) => (await call<{ id: string }>(rt, 'folders.create', name, parentId)).id;
  const bm = async (title: string, url: string, folderId: string) => (await call<Bookmark>(rt, 'bookmarks.create', { title, url, folderId })).id;
  const titles = async (id: string) => { await flush(20); return (await call<Bookmark[]>(rt, 'bookmarks.inFolder', id)).map((b) => b.title).filter((t) => !['Exemplo', 'GitHub'].includes(t)).sort(); };
  return { rt, bar, outros, folder, bm, titles };
}

describe('copiar para a mesma pasta pergunta (0.23.0)', () => {
  it('copy: itens já na pasta de destino viram conflito "sameFolder", sem substituir; mover não pergunta', async () => {
    const { rt, bar, folder, bm } = await setup();
    const a = await folder('Livros', bar.id); const b = await bm('Site', 'https://s.test/', bar.id);
    const c = await call<Array<{ sameFolder?: boolean; canReplace: boolean; existing: unknown }>>(rt, 'items.conflicts', [F(a), B(b)], bar.id, 'copy');
    expect(c).toHaveLength(2); expect(c.every((x) => x.sameFolder && !x.canReplace)).toBe(true);
    expect(await call(rt, 'items.conflicts', [F(a), B(b)], bar.id, 'move')).toEqual([]);
  });
  it('escolhas: manter os dois numera a cópia, não copiar não cria nada, substituir é recusado', async () => {
    const { rt, bar, bm, titles } = await setup();
    const b = await bm('Site', 'https://s.test/', bar.id);
    await call(rt, 'items.copy', [B(b)], bar.id, undefined, 'skip'); expect(await titles(bar.id)).toEqual(['Site']);
    await expect(call(rt, 'items.copy', [B(b)], bar.id, undefined, 'replace')).rejects.toThrow();
    expect(await titles(bar.id)).toEqual(['Site']);
    await call(rt, 'items.copy', [B(b)], bar.id, undefined, 'both'); expect(await titles(bar.id)).toEqual(['Site', 'Site (2)']);
  });
});

describe('lotes com duplicados parciais', () => {
  it('três favoritos, um já existe no destino: pular copia só os novos; manter os dois copia os três; substituir troca só o repetido', async () => {
    const { rt, bar, outros, bm, titles } = await setup();
    const a = await bm('A', 'https://a.test/', bar.id); const b = await bm('B', 'https://b.test/', bar.id); const c = await bm('C', 'https://c.test/', bar.id);
    await bm('B', 'https://b.test/', outros.id); await bm('X', 'https://x.test/', outros.id);
    const items = [B(a), B(b), B(c)];
    const found = await call<unknown[]>(rt, 'items.conflicts', items, outros.id, 'copy'); expect(found).toHaveLength(1);
    const skipped = await call<{ created: unknown[]; skipped: number }>(rt, 'items.copy', items, outros.id, undefined, 'skip');
    expect(skipped.created).toHaveLength(2); expect(skipped.skipped).toBe(1); expect(await titles(outros.id)).toEqual(['A', 'B', 'C', 'X']);
    const rep = await call<{ created: unknown[]; trashed: string[] }>(rt, 'items.copy', items, outros.id, undefined, 'replace');
    expect(rep.created).toHaveLength(3); expect(rep.trashed.length).toBeGreaterThanOrEqual(1);
  });
  it('mover em lote com um repetido: "não mover" deixa o repetido na origem e move os outros', async () => {
    const { rt, bar, outros, bm, titles } = await setup();
    const a = await bm('A', 'https://a.test/', bar.id); const b = await bm('B', 'https://b.test/', bar.id);
    await bm('B', 'https://b.test/', outros.id);
    const r = await call<{ moved: unknown[]; skipped: number }>(rt, 'items.move', [B(a), B(b)], outros.id, undefined, 'skip');
    expect(r.moved).toHaveLength(1); expect(r.skipped).toBe(1);
    expect(await titles(bar.id)).toEqual(['B']); expect(await titles(outros.id)).toEqual(['A', 'B']);
  });
});

describe('colar: revalidação (precheck)', () => {
  it('descarta o que sumiu e pasta para dentro de si mesma ou de uma descendente', async () => {
    const { rt, bar, outros, folder, bm } = await setup();
    const pai = await folder('Pai', bar.id); const filho = await folder('Filho', pai); const b = await bm('A', 'https://a.test/', bar.id);
    const v = await call<{ ok: unknown[]; gone: number; blocked: number }>(rt, 'items.precheck', [F(pai), F(filho), B(b), B('nao-existe'), B(b)], filho);
    expect(v.blocked).toBe(2); expect(v.gone).toBe(1); expect(v.ok).toEqual([B(b)]);
    const ok = await call<{ ok: unknown[]; blocked: number }>(rt, 'items.precheck', [F(pai)], outros.id); expect(ok.ok).toHaveLength(1); expect(ok.blocked).toBe(0);
    const top = await call<{ blocked: number }>(rt, 'items.precheck', [F(bar.id)], outros.id); expect(top.blocked).toBe(1); // pasta de topo do Chrome
  });
});

describe('área de transferência do Fenix', () => {
  const items = [{ kind: 'bookmark' as const, id: 'b1' }];
  it('só vale se o texto/selo colado for o que o Fenix copiou', () => {
    const c = setClip('copy', items, clipText(['https://a.test/']))!;
    expect(isOurs(c, { text: 'https://a.test/', seal: '' })).toBe(true);
    expect(isOurs(c, { text: 'outra coisa', seal: '' })).toBe(false);
    expect(isOurs(c, { text: 'outra coisa', seal: c.nonce })).toBe(true);
    expect(isOurs(c, { text: 'https://a.test/', seal: 'selo-errado' })).toBe(false);
    expect(isOurs({ ...c, text: '' }, { text: '', seal: '' })).toBe(false);
  });
  it('vence em 1 hora e ignora dados inválidos', () => {
    const c = setClip('cut', items, 'x', 1000)!; expect(peekClip(1000 + CLIP_TTL_MS - 1)).not.toBeNull();
    expect(isFresh(c, 1000 + CLIP_TTL_MS + 1)).toBe(false);
    expect(setClip('copy', [], 'x')).toBeNull(); expect(setClip('copy', [{ kind: 'x', id: 1 } as never], 'x')).toBeNull();
  });
  it('texto de uma linha por item, sem quebras internas', () => { expect(clipText(['a\nb', '', ' c '])).toBe('a b\nc'); });
});
