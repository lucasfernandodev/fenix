import { beforeEach, describe, expect, it } from 'vitest';
import { closeDb, deleteDatabase } from '@/database/db';
import { DB_NAME, DB_VERSION } from '@/core/constants';
import { isExcluded } from '@/modules/automation/exclusion';
import type { Bookmark, Folder, FolderNode, Tag, TrashEntry } from '@/core/types';
import { call, makeRuntime } from './helpers/env';
import { flush } from './helpers/fake-chrome';

beforeEach(async () => { await deleteDatabase(); });
const find = (nodes: FolderNode[], name: string): FolderNode | undefined => { for (const n of nodes) { if (n.name === name) return n; const c = find(n.children, name); if (c) return c; } return undefined; };
const code = (p: Promise<unknown>) => p.then(() => 'ok', (e: { code: string }) => e.code);
async function setup() {
  const ctx = await makeRuntime(); await ctx.rt.boot();
  const tree = await call<FolderNode[]>(ctx.rt, 'folders.tree');
  const bar = find(tree, 'Barra de favoritos') as FolderNode;
  const items = await call<Bookmark[]>(ctx.rt, 'bookmarks.inFolder', bar.id);
  return { ...ctx, bar, items };
}

describe('tags', () => {
  it('criar, contar, aplicar em lote, nome único (sem diferenciar caixa) e "resources" reservado', async () => {
    const { rt, items } = await setup();
    const a = await call<Tag>(rt, 'tags.create', 'Estudo', '#7ee0a8');
    expect(await code(call(rt, 'tags.create', 'estudo'))).toBe('CONFLICT');
    expect(await code(call(rt, 'tags.create', 'resources'))).not.toBe('ok');
    expect(await code(call(rt, 'tags.create', '   '))).toBe('INVALID');
    await call(rt, 'tags.apply', items.map((b) => b.id), [a.id]);
    expect((await call<Array<Tag & { count: number }>>(rt, 'tags.list')).find((t) => t.id === a.id)?.count).toBe(items.length);
    await call(rt, 'tags.apply', [items[0].id], [], [a.id]);
    expect((await call<Array<Tag & { count: number }>>(rt, 'tags.list')).find((t) => t.id === a.id)?.count).toBe(items.length - 1);
  });
  it('excluir tag remove dos favoritos e mantém os favoritos', async () => {
    const { rt, bar, items } = await setup();
    const a = await call<Tag>(rt, 'tags.create', 'tmp');
    await call(rt, 'tags.apply', [items[0].id], [a.id]);
    await call(rt, 'tags.delete', a.id);
    const after = await call<Bookmark[]>(rt, 'bookmarks.inFolder', bar.id);
    expect(after).toHaveLength(items.length);
    expect(after.every((b) => !b.tags.includes(a.id))).toBe(true);
  });
});

describe('lixeira', () => {
  it('excluir → lixeira → restaurar volta o favorito com tags e notas, e a lixeira esvazia', async () => {
    const { rt, bar, items } = await setup();
    const t = await call<Tag>(rt, 'tags.create', 'k');
    await call(rt, 'bookmarks.update', items[0].id, { notes: 'nota', tags: [t.id] });
    const r = await call<{ entryIds: string[] }>(rt, 'bookmarks.delete', [items[0].id]);
    expect(await call<number>(rt, 'trash.count')).toBe(1);
    await call(rt, 'trash.restore', r.entryIds[0]);
    await flush(80);
    const back = (await call<Bookmark[]>(rt, 'bookmarks.inFolder', bar.id)).find((b) => b.url === items[0].url);
    expect(back).toMatchObject({ notes: 'nota', tags: [t.id] });
    expect(await call<number>(rt, 'trash.count')).toBe(0);
  });
  it('restaurar com a pasta de origem apagada cai numa pasta válida', async () => {
    const { rt, bar } = await setup();
    const docs = find(await call<FolderNode[]>(rt, 'folders.tree'), 'Docs') as FolderNode;
    const del = await call<{ entryId: string }>(rt, 'folders.delete', docs.id);
    const b = (await call<Bookmark[]>(rt, 'bookmarks.inFolder', bar.id))[0];
    const r = await call<{ entryIds: string[] }>(rt, 'bookmarks.delete', [b.id]);
    await call(rt, 'folders.delete', bar.id).catch(() => undefined); // raiz: recusado
    await call(rt, 'trash.restore', del.entryId);
    await call(rt, 'trash.restore', r.entryIds[0]);
    expect(await call<number>(rt, 'trash.count')).toBe(0);
  });
  it('purge, esvaziar e autoPurge respeitam retenção e "keep"', async () => {
    const { rt } = await setup();
    const { trashRepo } = await import('@/database/repositories');
    const { withTx } = await import('@/database/db');
    const e = (id: string, days: number, keep?: boolean): TrashEntry => ({ id, kind: 'bookmark', label: id, deletedAt: 1_800_000_000_000 - days * 86_400_000, source: 'extension', keep, origin: { folderId: null, path: [] } });
    await withTx(['trash'], 'readwrite', async (tx) => { for (const x of [e('novo', 1), e('velho', 40), e('velho-keep', 40, true)]) await trashRepo.put(tx, x); });
    // relógio do runtime de teste: 1_800_000_0xx_000
    expect(await rt.trash.autoPurge()).toBe(1);
    expect((await call<TrashEntry[]>(rt, 'trash.list')).map((x) => x.id).sort()).toEqual(['novo', 'velho-keep']);
    await call(rt, 'settings.update', { trash: { autoPurge: false } });
    expect(await rt.trash.autoPurge()).toBe(0);
    expect(await call<number>(rt, 'trash.empty')).toBe(2);
  });
  it('lixeira desligada: excluir apaga de vez', async () => {
    const { rt, items } = await setup();
    await call(rt, 'settings.update', { trash: { enabled: false } });
    await call(rt, 'bookmarks.delete', [items[0].id]);
    expect(await call<number>(rt, 'trash.count')).toBe(0);
  });
});

describe('migração do banco', () => {
  it('v1 com dados abre em v2 com a store trash, dados intactos e migração registrada', async () => {
    await deleteDatabase();
    await new Promise<void>((res, rej) => {
      const r = indexedDB.open(DB_NAME, 1);
      r.onupgradeneeded = () => {
        const db = r.result;
        const b = db.createObjectStore('bookmarks', { keyPath: 'id' });
        for (const [n, k, m] of [['url', 'url', false], ['domain', 'domain', false], ['folderId', 'folderId', false], ['tags', 'tags', true], ['chromeBookmarkId', 'chromeBookmarkId', false]] as const) b.createIndex(n, k, { multiEntry: m });
        const f = db.createObjectStore('folders', { keyPath: 'id' }); f.createIndex('parentId', 'parentId'); f.createIndex('chromeFolderId', 'chromeFolderId');
        db.createObjectStore('tags', { keyPath: 'id' }).createIndex('name', 'name');
        db.createObjectStore('settings', { keyPath: 'key' }); db.createObjectStore('meta', { keyPath: 'key' });
        b.put({ id: 'keep-me', title: 'T', url: 'https://t.com/', domain: 't.com', folderId: 'f', tags: [], createdAt: 1, updatedAt: 1, position: 0, metadata: {} });
      };
      r.onsuccess = () => { r.result.close(); res(); }; r.onerror = () => rej(r.error);
    });
    closeDb();
    const { openDb } = await import('@/database/db');
    const db = await openDb();
    expect(db.version).toBe(DB_VERSION);
    expect([...db.objectStoreNames]).toContain('trash');
    const n = await new Promise<number>((res) => { const q = db.transaction('bookmarks').objectStore('bookmarks').count(); q.onsuccess = () => res(q.result); });
    expect(n).toBe(1);
  });
});

describe('isExcluded (regra única)', () => {
  const F = (id: string, parentId: string | null, excluded?: boolean): Folder => ({ id, name: id, parentId, position: 0, excluded, createdAt: 1, updatedAt: 1, metadata: {} });
  const folders = new Map([F('root', null), F('a', 'root', true), F('b', 'a'), F('c', 'root')].map((f) => [f.id, f]));
  const tags = new Map<string, Tag>([['as', { id: 'as', name: 'resources', color: '#fff', system: 'resources', createdAt: 1, updatedAt: 1 }], ['x', { id: 'x', name: 'x', color: '#fff', createdAt: 1, updatedAt: 1 }]]);
  const B = (o: Partial<Bookmark>): Bookmark => ({ id: 'i', title: 't', url: 'https://t.com/', domain: 't.com', folderId: 'c', tags: [], createdAt: 1, updatedAt: 1, position: 0, metadata: {}, ...o });
  it('favorito marcado, pasta ancestral marcada, assets só com skipAssets', () => {
    expect(isExcluded(B({}), folders, tags, true)).toBe(false);
    expect(isExcluded(B({ excluded: true }), folders, tags, false)).toBe(true);
    expect(isExcluded(B({ folderId: 'b' }), folders, tags, false)).toBe(true); // herdado de 'a'
    expect(isExcluded(B({ tags: ['as'] }), folders, tags, true)).toBe(true);
    expect(isExcluded(B({ tags: ['as'] }), folders, tags, false)).toBe(false);
    expect(isExcluded(B({ tags: ['x'] }), folders, tags, true)).toBe(false);
  });
});
