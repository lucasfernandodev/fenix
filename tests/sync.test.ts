import { beforeEach, describe, expect, it } from 'vitest';
import { deleteDatabase } from '@/database/db';
import { planReconcile, buildTrash } from '@/modules/sync/plan';
import { OriginGuard, SerialQueue } from '@/modules/sync/engine';
import type { Bookmark, Folder, FolderNode, TrashEntry } from '@/core/types';
import { call, makeRuntime, bm, folder } from './helpers/env';
import { flush } from './helpers/fake-chrome';

beforeEach(async () => { await deleteDatabase(); });
const tree = (rt: never) => call<FolderNode[]>(rt, 'folders.tree');
const find = (nodes: FolderNode[], name: string): FolderNode | undefined => { for (const n of nodes) { if (n.name === name) return n; const c = find(n.children, name); if (c) return c; } return undefined; };
const inFolder = (rt: never, id: string) => call<Bookmark[]>(rt, 'bookmarks.inFolder', id);

describe('peças puras', () => {
  const F = (id: string, parentId: string | null, name: string, chrome: string): Folder => ({ id, chromeFolderId: chrome, name, parentId, position: 0, createdAt: 1, updatedAt: 1, metadata: {} });
  it('planReconcile: sem diferenças o plano é vazio (idempotente)', () => {
    const f = [F('a', null, 'Barra', '1')];
    const b: Bookmark = { id: 'b', chromeBookmarkId: '5', title: 'T', url: 'https://t.com/', domain: 't.com', folderId: 'a', tags: ['x'], createdAt: 1, updatedAt: 1, position: 0, metadata: {} };
    const native = [folder('0', '', [{ id: '1', title: 'Barra', children: [{ id: '5', title: 'T', url: 'https://t.com/' }] }])];
    const p = planReconcile(native, f, [b], 9);
    expect(p).toMatchObject({ putFolders: [], putBookmarks: [], removedFolderIds: [], removedBookmarkIds: [] });
  });
  it('planReconcile: muda só título/URL/pasta/posição e preserva metadados', () => {
    const f = [F('a', null, 'Barra', '1')];
    const b: Bookmark = { id: 'b', chromeBookmarkId: '5', title: 'Velho', url: 'https://t.com/', domain: 't.com', folderId: 'a', tags: ['x'], description: 'd', notes: 'n', excluded: true, createdAt: 1, updatedAt: 1, position: 3, metadata: { k: 1 } };
    const native = [folder('0', '', [{ id: '1', title: 'Barra', children: [{ id: '5', title: 'Novo', url: 'https://t.com/novo' }] }])];
    const p = planReconcile(native, f, [b], 9);
    expect(p.putBookmarks).toHaveLength(1);
    expect(p.putBookmarks[0]).toMatchObject({ id: 'b', title: 'Novo', url: 'https://t.com/novo', position: 0, tags: ['x'], description: 'd', notes: 'n', excluded: true, metadata: { k: 1 } });
  });
  it('buildTrash: pasta vira UMA entrada com a subárvore inteira, mesmo sem listar os descendentes', () => {
    const fs = [F('a', null, 'Topo', '1'), { ...F('b', 'a', 'Sub', '7'), position: 0 }, { ...F('c', 'b', 'Sub2', '8'), position: 0 }];
    const bs: Bookmark[] = ['a', 'b', 'c'].map((fid, i) => ({ id: 'k' + i, chromeBookmarkId: String(20 + i), title: 't' + i, url: 'https://x.com/' + i, domain: 'x.com', folderId: fid, tags: [], createdAt: 1, updatedAt: 1, position: 0, metadata: {} }));
    const r = buildTrash(['b'], [], fs, bs, { source: 'chrome', now: 5 });
    expect(r.entries).toHaveLength(1);
    expect(r.entries[0]).toMatchObject({ kind: 'folder', label: 'Sub', origin: { folderId: 'a', path: ['Topo'] }, source: 'chrome' });
    expect(r.deleteFolderIds.sort()).toEqual(['b', 'c']); expect(r.deleteBookmarkIds.sort()).toEqual(['k1', 'k2']);
  });
  it('SerialQueue mantém a ordem e sobrevive a erros; OriginGuard consome uma vez e expira', async () => {
    const q = new SerialQueue(); const out: number[] = [];
    await Promise.all([q.run(async () => { await flush(10); out.push(1); }), q.run(async () => { throw new Error('x'); }).catch(() => out.push(2)), q.run(async () => { out.push(3); })]);
    expect(out).toEqual([1, 2, 3]);
    let t = 0; const g = new OriginGuard(100, () => t);
    g.expect('moved', '5'); expect(g.consume('moved', '5')).toBe(true); expect(g.consume('moved', '5')).toBe(false);
    g.expect('moved', '6'); t = 500; expect(g.consume('moved', '6')).toBe(false);
  });
});

describe('Chrome → Fenix (eventos)', () => {
  it('criar, renomear, mover e excluir no Chrome refletem no Fenix', async () => {
    const { rt, fake } = await makeRuntime(); await rt.boot();
    const bar = fake.idOf('Barra de favoritos');
    const n = await fake.create({ parentId: bar, title: 'Novo', url: 'https://novo.com/' });
    await flush();
    let t = await tree(rt as never);
    const barNode = find(t, 'Barra de favoritos') as FolderNode;
    expect((await inFolder(rt as never, barNode.id)).map((b) => b.title)).toContain('Novo');
    await fake.update(n.id, { title: 'Renomeado', url: 'https://novo.com/2' }); await flush();
    const rec = (await inFolder(rt as never, barNode.id)).find((b) => b.chromeBookmarkId === n.id) as Bookmark;
    expect(rec).toMatchObject({ title: 'Renomeado', url: 'https://novo.com/2', domain: 'novo.com' });
    await fake.move(n.id, { parentId: fake.idOf('Outros favoritos') }); await flush();
    expect((await call<Bookmark>(rt, 'bookmarks.get', rec.id)).folderId).toBe((find(await tree(rt as never), 'Outros favoritos') as FolderNode).id);
    await fake.remove(n.id); await flush();
    expect(await call(rt, 'bookmarks.get', rec.id).catch((e: { code: string }) => e.code)).toBe('NOT_FOUND');
    const trash = await call<TrashEntry[]>(rt, 'trash.list');
    expect(trash[0]).toMatchObject({ kind: 'bookmark', label: 'Renomeado', source: 'chrome' });
  });

  it('pasta excluída no Chrome (removeTree) não gera eventos dos descendentes e vai inteira para a lixeira', async () => {
    const { rt, fake } = await makeRuntime(); await rt.boot();
    await fake.removeTree(fake.idOf('Docs')); await flush();
    expect(find(await tree(rt as never), 'Docs')).toBeUndefined();
    expect(await call<number>(rt, 'bookmarks.count')).toBe(2);
    const trash = await call<TrashEntry[]>(rt, 'trash.list');
    expect(trash).toHaveLength(1); expect(trash[0]).toMatchObject({ kind: 'folder', label: 'Docs' }); expect(trash[0].tree?.bookmarks).toHaveLength(1);
  });

  it('política "manter": a entrada da lixeira nunca é esvaziada sozinha', async () => {
    const { rt, fake } = await makeRuntime(); await rt.boot();
    await call(rt, 'settings.update', { sync: { onNativeDelete: 'keep' }, trash: { retentionDays: 1 } });
    await fake.remove(fake.idOf('GitHub')); await flush();
    expect((await call<TrashEntry[]>(rt, 'trash.list'))[0].keep).toBe(true);
    await rt.maintenance(); // retenção vencida só para o que não é "manter"
    expect(await call<number>(rt, 'trash.count')).toBe(1);
  });

  it('reordenar no Chrome atualiza as posições', async () => {
    const { rt, fake } = await makeRuntime(); await rt.boot();
    const bar = fake.idOf('Barra de favoritos');
    await fake.move(fake.idOf('Exemplo'), { parentId: bar, index: 1 }); await flush();
    const barNode = find(await tree(rt as never), 'Barra de favoritos') as FolderNode;
    expect((await inFolder(rt as never, barNode.id)).map((b) => b.title)).toEqual(['Exemplo']);
    expect(barNode.children.map((c) => c.name)).toEqual(['Docs']);
  });
});

describe('Fenix → Chrome', () => {
  it('criar favorito: aparece no Chrome, guarda metadados, não duplica e não entra em ciclo', async () => {
    const { rt, fake } = await makeRuntime(); await rt.boot();
    const bar = find(await tree(rt as never), 'Barra de favoritos') as FolderNode;
    const tag = await call<{ id: string }>(rt, 'tags.create', 'estudo', '#7ee0a8');
    fake.calls.length = 0;
    const b = await call<Bookmark>(rt, 'bookmarks.create', { title: 'Meu', url: 'https://meu.com/x', folderId: bar.id, tags: [tag.id, 'nao-existe'], description: 'desc', notes: 'nota', excluded: true });
    await flush(80);
    expect(b).toMatchObject({ title: 'Meu', tags: [tag.id], description: 'desc', notes: 'nota', excluded: true, domain: 'meu.com' });
    expect(fake.has(b.chromeBookmarkId as string)).toBe(true);
    expect(await call<number>(rt, 'bookmarks.count')).toBe(4);
    expect(fake.calls).toEqual(['create']); // nenhuma chamada extra ao Chrome: sem ciclo
    expect(rt.engine.guard.size).toBe(0);
  });
  it('endereço inseguro ou inválido é recusado e nada é criado', async () => {
    const { rt, fake } = await makeRuntime(); await rt.boot();
    const bar = find(await tree(rt as never), 'Barra de favoritos') as FolderNode;
    fake.calls.length = 0;
    for (const url of ['javascript:alert(1)', 'data:text/html,x', 'nada']) expect(await call(rt, 'bookmarks.create', { url, folderId: bar.id }).catch((e: { code: string }) => e.code), url).toBe('INVALID');
    expect(fake.calls).toEqual([]);
  });
  it('editar título/URL propaga ao Chrome e preserva tags e notas', async () => {
    const { rt, fake } = await makeRuntime(); await rt.boot();
    const bar = find(await tree(rt as never), 'Barra de favoritos') as FolderNode;
    const ex = (await inFolder(rt as never, bar.id))[0];
    const tag = await call<{ id: string }>(rt, 'tags.create', 'x');
    await call(rt, 'bookmarks.update', ex.id, { notes: 'minha nota', tags: [tag.id] });
    const up = await call<Bookmark>(rt, 'bookmarks.update', ex.id, { title: 'Outro', url: 'https://example.com/b' });
    await flush();
    expect(up).toMatchObject({ title: 'Outro', url: 'https://example.com/b', notes: 'minha nota', tags: [tag.id] });
    const nodes = await fake.getChildren(fake.idOf('Barra de favoritos'));
    expect(nodes.find((n) => n.id === ex.chromeBookmarkId)).toMatchObject({ title: 'Outro', url: 'https://example.com/b' });
  });
  it('mover em lote: devolve a origem de cada um; soltar na própria pasta não faz nada; desfazer volta', async () => {
    const { rt, fake } = await makeRuntime(); await rt.boot();
    const t = await tree(rt as never); const bar = find(t, 'Barra de favoritos') as FolderNode, other = find(t, 'Outros favoritos') as FolderNode;
    const ex = (await inFolder(rt as never, bar.id))[0];
    fake.calls.length = 0;
    expect((await call<{ moved: unknown[] }>(rt, 'bookmarks.move', [ex.id], bar.id)).moved).toHaveLength(0);
    expect(fake.calls).toEqual([]);
    const r = await call<{ moved: Array<{ id: string; from: { folderId: string; position: number } }> }>(rt, 'bookmarks.move', [ex.id], other.id);
    expect(r.moved[0].from.folderId).toBe(bar.id);
    expect((await inFolder(rt as never, other.id)).map((b) => b.id)).toContain(ex.id);
    await call(rt, 'bookmarks.move', [ex.id], r.moved[0].from.folderId, r.moved[0].from.position); // desfazer
    expect((await inFolder(rt as never, bar.id)).map((b) => b.id)).toContain(ex.id);
    await flush();
  });
  it('excluir vai para a lixeira e restaurar devolve o MESMO registro (id, tags, notas) ao Chrome', async () => {
    const { rt, fake } = await makeRuntime(); await rt.boot();
    const bar = find(await tree(rt as never), 'Barra de favoritos') as FolderNode;
    const tag = await call<{ id: string }>(rt, 'tags.create', 'guardar');
    const ex = (await inFolder(rt as never, bar.id))[0];
    await call(rt, 'bookmarks.update', ex.id, { notes: 'importante', tags: [tag.id] });
    const del = await call<{ trashed: number; entryIds: string[] }>(rt, 'bookmarks.delete', [ex.id]);
    await flush();
    expect(del.trashed).toBe(1); expect(fake.has(ex.chromeBookmarkId as string)).toBe(false);
    expect((await call<TrashEntry[]>(rt, 'trash.list'))[0]).toMatchObject({ source: 'extension', label: 'Exemplo', origin: { path: ['Barra de favoritos'] } });
    await call(rt, 'trash.restore', del.entryIds[0]); await flush();
    const back = await call<Bookmark>(rt, 'bookmarks.get', ex.id);
    expect(back).toMatchObject({ id: ex.id, notes: 'importante', tags: [tag.id], folderId: bar.id });
    expect(fake.has(back.chromeBookmarkId as string)).toBe(true);
    expect(await call<number>(rt, 'trash.count')).toBe(0);
    expect(await call<number>(rt, 'bookmarks.count')).toBe(3);
  });
  it('pasta: criar, renomear, mover, excluir e restaurar a subárvore com metadados', async () => {
    const { rt, fake } = await makeRuntime(); await rt.boot();
    const t = await tree(rt as never); const bar = find(t, 'Barra de favoritos') as FolderNode, other = find(t, 'Outros favoritos') as FolderNode;
    const f = await call<Folder>(rt, 'folders.create', 'Nova', bar.id, true);
    expect(f).toMatchObject({ name: 'Nova', excluded: true });
    await call(rt, 'folders.rename', f.id, 'Renomeada');
    await call(rt, 'folders.move', f.id, other.id); await flush();
    expect(fake.has(f.chromeFolderId as string)).toBe(true);
    const docs = find(await tree(rt as never), 'Docs') as FolderNode;
    const mdn = (await inFolder(rt as never, docs.id))[0];
    await call(rt, 'bookmarks.update', mdn.id, { notes: 'ref' });
    const del = await call<{ entryId: string; bookmarks: number; folders: number }>(rt, 'folders.delete', docs.id);
    expect(del).toMatchObject({ bookmarks: 1, folders: 1 }); await flush();
    expect(fake.has(docs.chromeFolderId as string)).toBe(false);
    await call(rt, 'trash.restore', del.entryId); await flush();
    const back = find(await tree(rt as never), 'Docs') as FolderNode;
    expect(back.id).toBe(docs.id);
    expect((await inFolder(rt as never, back.id))[0]).toMatchObject({ id: mdn.id, notes: 'ref' });
  });
  it('regras de pasta: raízes do Chrome são fixas e não se move para dentro de si mesma', async () => {
    const { rt } = await makeRuntime(); await rt.boot();
    const t = await tree(rt as never); const bar = find(t, 'Barra de favoritos') as FolderNode, docs = find(t, 'Docs') as FolderNode;
    const code = (p: Promise<unknown>) => p.catch((e: { code: string }) => e.code);
    expect(await code(call(rt, 'folders.rename', bar.id, 'x'))).toBe('INVALID');
    expect(await code(call(rt, 'folders.delete', bar.id))).toBe('INVALID');
    expect(await code(call(rt, 'folders.move', bar.id, docs.id))).toBe('INVALID');
    expect(await code(call(rt, 'folders.move', bar.id, bar.id))).toBe('INVALID');
    const sub = await call<Folder>(rt, 'folders.create', 'Sub', docs.id);
    expect(await code(call(rt, 'folders.move', docs.id, sub.id))).toBe('INVALID');
    expect(await code(call(rt, 'folders.create', '   ', bar.id))).toBe('INVALID');
  });
  it('operações em paralelo na mesma pasta ficam consistentes (fila serial)', async () => {
    const { rt, fake } = await makeRuntime(); await rt.boot();
    const bar = find(await tree(rt as never), 'Barra de favoritos') as FolderNode;
    const before = (await fake.getChildren(fake.idOf('Barra de favoritos'))).filter((n) => n.url).length;
    await Promise.all(Array.from({ length: 12 }, (_, i) => call(rt, 'bookmarks.create', { title: 'P' + i, url: `https://p.com/${i}`, folderId: bar.id })));
    await flush(80);
    const items = await inFolder(rt as never, bar.id);
    expect(items).toHaveLength(13);
    const pos = items.map((b) => b.position);
    expect(new Set(pos).size).toBe(13);
    expect([...pos].sort((a, b) => a - b)).toEqual(pos); // posição = índice nativo (compartilhado com pastas)
    expect(new Set(items.map((b) => b.chromeBookmarkId)).size).toBe(13);
    expect((await fake.getChildren(fake.idOf('Barra de favoritos'))).filter((n) => n.url).length).toBe(before + 12);
  });
});

describe('recuperação', () => {
  it('comando interrompido (journal) e eventos perdidos: a inicialização reconcilia', async () => {
    const { rt, fake, markers } = await makeRuntime({ listen: false }); await rt.boot();
    // simula: o Chrome mudou enquanto o worker estava morto e havia um comando em andamento
    await fake.create({ parentId: fake.idOf('Barra de favoritos'), title: 'Durante a queda', url: 'https://queda.com/' });
    await fake.removeTree(fake.idOf('Docs'));
    const { metaRepo } = await import('@/database/repositories');
    await metaRepo.put('inflight', { op: 'bookmarks.create', at: 1 });
    const { rt: rt2 } = await makeRuntime({ fake, fresh: false, marker: markers.value, listen: false });
    await rt2.boot();
    const titles: string[] = []; for (const n of await call<FolderNode[]>(rt2, 'folders.tree')) titles.push(...(await inFolder(rt2 as never, n.id)).map((b) => b.title));
    expect(titles).toContain('Durante a queda');
    expect(find(await tree(rt2 as never), 'Docs')).toBeUndefined();
    expect(await metaRepo.get('inflight')).toBeNull();
  });
  it('falha do Chrome no meio de uma operação: o erro volta e o estado fica consistente', async () => {
    const { rt, fake } = await makeRuntime(); await rt.boot();
    const bar = find(await tree(rt as never), 'Barra de favoritos') as FolderNode;
    const ex = (await inFolder(rt as never, bar.id))[0];
    const orig = fake.update.bind(fake); fake.update = async () => { throw new Error('Chrome recusou'); };
    expect(await call(rt, 'bookmarks.update', ex.id, { title: 'Falha' }).catch((e: Error) => e.message)).toMatch(/Chrome recusou/);
    fake.update = orig;
    expect((await call<Bookmark>(rt, 'bookmarks.get', ex.id)).title).toBe('Exemplo');
    const { metaRepo } = await import('@/database/repositories');
    expect(await metaRepo.get('inflight')).toBeNull();
  });
});
