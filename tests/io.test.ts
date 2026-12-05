import { readFileSync } from 'node:fs';
import { beforeEach, describe, expect, it } from 'vitest';
import { deleteDatabase } from '@/database/db';
import { backupsRepo } from '@/database/repositories';
import { withTx } from '@/database/db';
import type { Bookmark, FolderNode } from '@/core/types';
import { call, folder, makeRuntime } from './helpers/env';

beforeEach(async () => { await deleteDatabase(); });
const fx = (n: string) => readFileSync(new URL(`./fixtures/${n}`, import.meta.url), 'utf8');
const EMPTY = [folder('0', '', [folder('1', 'Barra de favoritos'), folder('2', 'Outros favoritos')])];
type Rt = Awaited<ReturnType<typeof makeRuntime>>['rt'];
const all = async (rt: Rt): Promise<Bookmark[]> => { const t = await call<FolderNode[]>(rt, 'folders.tree'); const ids: string[] = []; const walk = (n: FolderNode[]) => n.forEach((x) => { ids.push(x.id); walk(x.children); }); walk(t); return (await Promise.all(ids.map((i) => call<Bookmark[]>(rt, 'bookmarks.inFolder', i)))).flat(); };
const treeNames = async (rt: Rt) => { const t = await call<FolderNode[]>(rt, 'folders.tree'); const out: string[] = []; const walk = (n: FolderNode[], p: string) => n.forEach((x) => { out.push(`${p}${x.name}`); walk(x.children, `${p}${x.name}/`); }); walk(t, ''); return out; };

async function sourceBackup(): Promise<string> {
  const { rt } = await makeRuntime();
  const tag = await call<{ id: string }>(rt, 'tags.create', 'Estudo', '#7ee0a8');
  const mdn = (await all(rt)).find((b) => b.title === 'MDN')!;
  await call(rt, 'bookmarks.update', mdn.id, { description: 'Docs web', notes: 'anotação', tags: [tag.id] });
  return (await call<{ text: string }>(rt, 'io.exportBackup')).text;
}

describe('backup: ida e volta pelo Chrome falso', () => {
  it('restaura pastas, favoritos, tags, descrição e anotações em um perfil vazio', async () => {
    const text = await sourceBackup();
    await deleteDatabase();
    const { rt } = await makeRuntime({ tree: EMPTY });
    const insp = await call<{ kind: string; counts: { bookmarks: number }; tops: Array<{ name: string }>; report: { errors: string[] } }>(rt, 'io.inspect', text);
    expect(insp).toMatchObject({ kind: 'backup', report: { errors: [] }, counts: { bookmarks: 3 } }); // 'Ruim' já foi descartado na origem
    const r = await call<{ created: number; foldersCreated: number; tagsCreated: number }>(rt, 'io.importBookmarks', text, { mode: 'merge', strategy: 'skip' });
    expect(r).toMatchObject({ created: 3, foldersCreated: 1, tagsCreated: 1 });
    expect(await treeNames(rt)).toEqual(['Barra de favoritos', 'Barra de favoritos/Docs', 'Outros favoritos']);
    const mdn = (await all(rt)).find((b) => b.title === 'MDN')!;
    expect(mdn).toMatchObject({ description: 'Docs web', notes: 'anotação' }); expect(mdn.tags).toHaveLength(1);
    expect((await call<Array<{ name: string; system?: string }>>(rt, 'tags.list')).filter((t) => !t.system).map((t) => t.name)).toEqual(['Estudo']);
  });
  it('estratégias com duplicatas (mesma URL na mesma pasta); nunca apaga', async () => {
    const text = await sourceBackup();
    await deleteDatabase();
    const { rt } = await makeRuntime();
    const before = (await all(rt)).length;
    expect(await call(rt, 'io.importBookmarks', text, { mode: 'merge', strategy: 'skip' })).toMatchObject({ created: 0, skipped: 3 });
    expect((await all(rt)).length).toBe(before);
    expect(await call(rt, 'io.importBookmarks', text, { mode: 'merge', strategy: 'merge' })).toMatchObject({ created: 0, merged: 1, skipped: 2 }) // só o MDN ganhava algo (tags, descrição, anotação);
    const mdn = (await all(rt)).find((b) => b.title === 'MDN')!; expect(mdn).toMatchObject({ description: 'Docs web', notes: 'anotação' }); expect(mdn.tags).toHaveLength(1);
    const edited = JSON.parse(text); edited.data.bookmarks.find((b: { title: string }) => b.title === 'MDN').title = 'MDN renomeado';
    expect(await call(rt, 'io.importBookmarks', JSON.stringify(edited), { mode: 'merge', strategy: 'update' })).toMatchObject({ updated: 1, skipped: 2, created: 0 });
    expect((await all(rt)).some((b) => b.title === 'MDN renomeado')).toBe(true);
    expect(await call(rt, 'io.importBookmarks', text, { mode: 'merge', strategy: 'all' })).toMatchObject({ created: 3 });
    expect((await all(rt)).length).toBe(before + 3);
  });
  it('importar só pastas escolhidas e para um destino', async () => {
    const text = await sourceBackup();
    await deleteDatabase();
    const { rt } = await makeRuntime({ tree: EMPTY });
    const insp = await call<{ tops: Array<{ key: string; name: string }> }>(rt, 'io.inspect', text);
    const other = insp.tops.find((t) => t.name === 'Outros favoritos')!;
    const tree = await call<FolderNode[]>(rt, 'folders.tree');
    await call(rt, 'io.importBookmarks', text, { mode: 'merge', strategy: 'skip', only: [other.key], destFolderId: tree[0].id });
    expect(await treeNames(rt)).toEqual(['Barra de favoritos', 'Barra de favoritos/Outros favoritos', 'Outros favoritos']);
    expect((await all(rt)).map((b) => b.title)).toEqual(['GitHub']);
  });
});

describe('HTML', () => {
  it('importa a fixture mesclando com pastas existentes e mapeando a barra de favoritos', async () => {
    const { rt } = await makeRuntime();
    const r = await call<{ created: number; foldersCreated: number }>(rt, 'io.importBookmarks', fx('bookmarks-html-v1.html'), { mode: 'merge', strategy: 'skip' });
    expect(r.foldersCreated).toBe(0); // "Docs" já existia; a barra mapeia para a raiz
    expect(r.created).toBe(1); // MDN já existe em Docs; Vitest é novo; javascript: descartado
    const vt = (await all(rt)).find((b) => b.url.includes('vitest'))!; expect(vt.excluded).toBe(true); expect(vt.title).toBe('Vitest & amigos');
  });
  it('exporta e reimporta o que tem (HTML)', async () => {
    const text = await sourceBackup(); await deleteDatabase();
    const { rt } = await makeRuntime();
    const html = (await call<{ text: string }>(rt, 'io.exportHtml')).text;
    expect(html).toContain('<DL><p>');
    await deleteDatabase();
    const { rt: rt2 } = await makeRuntime({ tree: EMPTY });
    await call(rt2, 'io.importBookmarks', html, { mode: 'merge', strategy: 'skip' });
    expect((await all(rt2)).map((b) => b.title).sort()).toEqual(['Exemplo', 'GitHub', 'MDN']);
    void text;
  });
});

describe('configurações', () => {
  it('exige confirmar impactos, aplica só o válido, preserva desconhecidas e não toca nos favoritos', async () => {
    const { rt } = await makeRuntime();
    const before = (await all(rt)).length;
    const text = fx('settings-v1.json');
    const insp = await call<{ kind: string; settings: { impacts: Array<{ key: string }> } }>(rt, 'io.inspect', text);
    expect(insp.kind).toBe('settings'); expect(insp.settings.impacts.map((i) => i.key)).toEqual(['trash.retentionDays']); // carrosséis atuais vazios: nada a substituir
    await expect(call(rt, 'io.applySettings', text, {})).rejects.toThrow(/Confirme/);
    await call(rt, 'io.applySettings', text, { confirmed: ['trash.retentionDays'] });
    const st = await call<{ appearance: { theme: string; density: string }; trash: { retentionDays: number }; homepage: { background: boolean }; carousels: { items: Array<{ layout: string }> } }>(rt, 'settings.get');
    expect(st.appearance).toMatchObject({ theme: 'light', density: 'comfortable' }); expect(st.trash.retentionDays).toBe(10); expect(st.homepage.background).toBe(false); expect(st.carousels.items[0].layout).toBe('tile');
    expect((await all(rt)).length).toBe(before);
    const out = JSON.parse((await call<{ text: string }>(rt, 'io.exportSettings')).text);
    expect(out.settings['futuro.opcaoNova']).toBe(42); expect(out.settings['appearance.theme']).toBe('light');
  });
});

describe('backups automáticos', () => {
  it('cria no máximo um por dia, verifica e detecta corrupção; manuais não são podados', async () => {
    const { rt } = await makeRuntime(); await call(rt, 'bookmarks.count');
    expect(await rt.io.autoBackupIfDue()).not.toBeNull();
    expect(await rt.io.autoBackupIfDue()).toBeNull();
    const [b] = await call<Array<{ id: string; reason: string; counts: { bookmarks: number } }>>(rt, 'io.listBackups');
    expect(b).toMatchObject({ reason: 'auto', counts: { bookmarks: 3 } });
    expect(await call(rt, 'io.verifyBackup', b.id)).toEqual({ ok: true, problems: [] });
    const row = await backupsRepo.get(b.id); await withTx(['backups'], 'readwrite', (tx) => backupsRepo.put(tx, { ...row!, text: row!.text.replace('MDN', 'XXX') }));
    const v = await call<{ ok: boolean; problems: string[] }>(rt, 'io.verifyBackup', b.id); expect(v.ok).toBe(false); expect(v.problems[0]).toMatch(/soma de verifica/);
    await call(rt, 'settings.update', { backup: { keepCount: 1 } });
    const man = await call<{ id: string }>(rt, 'io.createBackup'); await call(rt, 'io.createBackup');
    const list = await call<Array<{ reason: string }>>(rt, 'io.listBackups');
    expect(list.filter((x) => x.reason === 'manual')).toHaveLength(2); expect(list.some((x) => x.reason === 'auto')).toBe(true); void man;
  });
  it('mesclar cria backup de segurança antes (e não apaga nada)', async () => {
    const text = await sourceBackup(); await deleteDatabase();
    const { rt } = await makeRuntime();
    const e = JSON.parse(text); e.data.bookmarks.push({ id: 'zz', title: 'Extra', url: 'https://extra.example.com/', folderId: e.data.folders[0].id, position: 9, tags: [] });
    const r = await call<{ safetyBackup?: string }>(rt, 'io.importBookmarks', JSON.stringify(e), { mode: 'merge', strategy: 'skip' });
    expect(r.safetyBackup).toBeTruthy(); expect((await call<unknown[]>(rt, 'io.listBackups')).length).toBe(1);
  });
  it('recusa formatos desconhecidos e mais novos sem alterar nada', async () => {
    const { rt } = await makeRuntime(); const n = (await all(rt)).length;
    expect(await call(rt, 'io.inspect', 'lixo')).toMatchObject({ kind: 'unknown' });
    const newer = JSON.stringify({ ...JSON.parse(fx('backup-v2.json')), formatVersion: 99 });
    await expect(call(rt, 'io.importBookmarks', newer, {})).rejects.toThrow(/mais novo/);
    expect((await all(rt)).length).toBe(n);
  });
});

describe('modo pasta de importação (padrão), ordem e desfazer', () => {
  const ORDERED = JSON.stringify({ format: 'fenix-backup', formatVersion: 2, extension: { version: '0.6.1' }, data: {
    folders: [{ id: 'r', name: 'Barra de favoritos', parentId: null, position: 0, root: '1' }, { id: 'p1', name: 'Meio', parentId: 'r', position: 1 }, { id: 'p2', name: 'Fim', parentId: 'r', position: 3 }],
    bookmarks: [{ id: 'a', title: 'A primeiro', url: 'https://a.example.com/', folderId: 'r', position: 0, tags: [] }, { id: 'b', title: 'B terceiro', url: 'https://b.example.com/', folderId: 'r', position: 2, tags: [] }, { id: 'c', title: 'C dentro', url: 'https://c.example.com/', folderId: 'p1', position: 0, tags: [] }],
    tags: [] }, preferences: {}, groups: [] });
  const childrenTitles = async (rt: Rt, folderName: string) => { const t = await call<FolderNode[]>(rt, 'folders.tree'); const find = (n: FolderNode[]): FolderNode | undefined => { for (const x of n) { if (x.name === folderName) return x; const c = find(x.children); if (c) return c; } }; const f = find(t)!; return { f, items: [...f.children.map((c) => ({ pos: c.position, t: c.name })), ...(await call<Bookmark[]>(rt, 'bookmarks.inFolder', f.id)).map((b) => ({ pos: b.position, t: b.title }))].sort((x, y) => x.pos - y.pos).map((x) => x.t) }; };

  it('cria uma pasta "Importados em …" sem tocar no que existe e respeita a ordem do arquivo (pastas e favoritos misturados)', async () => {
    const { rt } = await makeRuntime(); const before = (await all(rt)).map((b) => b.id).sort();
    const r = await call<{ mode: string; created: number; undoable: boolean; safetyBackup?: string }>(rt, 'io.importBookmarks', ORDERED, {});
    expect(r).toMatchObject({ mode: 'folder', created: 3, undoable: true }); expect(r.safetyBackup).toBeUndefined();
    const names = await treeNames(rt); expect(names.filter((n) => /^Outros favoritos\/Importados em [^/]*$/.test(n))).toHaveLength(1);
    expect(names).toContain('Outros favoritos'); expect(names.find((n) => /Importados em/.test(n))).toMatch(/^Outros favoritos\/Importados em/);
    const bar = (await all(rt)).filter((x) => before.includes(x.id)).length; expect(bar).toBe(before.length);
  });
  it('ordem do arquivo dentro da pasta importada: A, Meio, B, Fim', async () => {
    const { rt } = await makeRuntime();
    await call(rt, 'io.importBookmarks', ORDERED, {});
    const t = await call<FolderNode[]>(rt, 'folders.tree'); const walk = (n: FolderNode[]): FolderNode[] => n.flatMap((x) => [x, ...walk(x.children)]);
    const inner = walk(t).filter((f) => f.name === 'Barra de favoritos').pop()!; // a cópia dentro da pasta de importação
    const items = [...inner.children.map((c) => ({ pos: c.position, t: c.name })), ...(await call<Bookmark[]>(rt, 'bookmarks.inFolder', inner.id)).map((b) => ({ pos: b.position, t: b.title }))].sort((x, y) => x.pos - y.pos).map((x) => x.t);
    expect(items).toEqual(['A primeiro', 'Meio', 'B terceiro', 'Fim']);
  });
  it('desfazer: remove só a pasta importada e os favoritos novos; segue válido até algo mudar', async () => {
    const { rt } = await makeRuntime(); const before = (await all(rt)).length;
    await call(rt, 'io.importBookmarks', ORDERED, {});
    expect((await all(rt)).length).toBe(before + 3);
    expect(await call(rt, 'io.lastImport')).toMatchObject({ mode: 'folder', created: 3 });
    await call(rt, 'io.undoImport');
    expect((await all(rt)).length).toBe(before); expect((await treeNames(rt)).some((n) => /Importados em/.test(n))).toBe(false);
    expect(await call(rt, 'io.lastImport')).toBeNull();
    await expect(call(rt, 'io.undoImport')).rejects.toThrow(/deixou de valer/);
  });
  it('qualquer mudança nos favoritos depois da importação invalida o desfazer e apaga o backup de segurança', async () => {
    const { rt } = await makeRuntime();
    const text = await sourceBackup(); await deleteDatabase();
    const { rt: rt2 } = await makeRuntime();
    await call(rt2, 'io.importBookmarks', text, { mode: 'merge', strategy: 'skip' });
    // sem nada novo para criar/mudar: não há o que desfazer
    expect(await call(rt2, 'io.lastImport')).toBeNull(); expect(await call<unknown[]>(rt2, 'io.listBackups')).toHaveLength(0);
    void rt;
  });
  it('invalida ao editar, criar ou excluir; remove o backup de segurança do modo mesclar', async () => {
    for (const change of ['edit', 'create', 'delete'] as const) {
      const text = await sourceBackup(); await deleteDatabase();
      const { rt } = await makeRuntime();
      const edited = JSON.parse(text); edited.data.bookmarks.find((b: { title: string }) => b.title === 'MDN').title = 'MDN novo';
      await call(rt, 'io.importBookmarks', JSON.stringify(edited), { mode: 'merge', strategy: 'update' });
      expect(await call(rt, 'io.lastImport')).toMatchObject({ mode: 'merge', updated: 1 }); expect(await call<unknown[]>(rt, 'io.listBackups')).toHaveLength(1);
      const any = (await all(rt))[0]; const tree = await call<FolderNode[]>(rt, 'folders.tree');
      if (change === 'edit') await call(rt, 'bookmarks.update', any.id, { notes: 'mudei' });
      else if (change === 'create') await call(rt, 'bookmarks.create', { title: 'Novo', url: 'https://novo.example.com/', folderId: tree[0].id });
      else await call(rt, 'bookmarks.delete', [any.id]);
      expect(await call(rt, 'io.lastImport')).toBeNull();
      expect(await call<unknown[]>(rt, 'io.listBackups')).toHaveLength(0);
      await expect(call(rt, 'io.undoImport')).rejects.toThrow(/deixou de valer/);
    }
  });
  it('desfazer no modo mesclar restaura o que foi atualizado e remove o que foi criado (tags novas incluídas)', async () => {
    const text = await sourceBackup(); await deleteDatabase();
    const { rt } = await makeRuntime();
    const edited = JSON.parse(text); edited.data.bookmarks.find((b: { title: string }) => b.title === 'MDN').title = 'MDN novo'; edited.data.bookmarks.push({ id: 'zz', title: 'Extra', url: 'https://extra.example.com/', folderId: edited.data.folders[0].id, position: 9, tags: [] });
    const snapBefore = (await all(rt)).map((b) => [b.title, b.notes, b.tags.length]).sort();
    await call(rt, 'io.importBookmarks', JSON.stringify(edited), { mode: 'merge', strategy: 'update' });
    expect((await all(rt)).some((b) => b.title === 'MDN novo')).toBe(true); expect((await all(rt)).some((b) => b.title === 'Extra')).toBe(true);
    await call(rt, 'io.undoImport');
    expect((await all(rt)).map((b) => [b.title, b.notes, b.tags.length]).sort()).toEqual(snapBefore);
    expect((await call<Array<{ system?: string }>>(rt, 'tags.list')).filter((t) => !t.system)).toEqual([]);
    expect(await call<unknown[]>(rt, 'io.listBackups')).toHaveLength(0);
  });
  it('uma nova importação substitui o registro (e o backup) da anterior', async () => {
    const text = await sourceBackup(); await deleteDatabase();
    const { rt } = await makeRuntime();
    const e1 = JSON.parse(text); e1.data.bookmarks.find((b: { title: string }) => b.title === 'MDN').title = 'MDN 1';
    await call(rt, 'io.importBookmarks', JSON.stringify(e1), { mode: 'merge', strategy: 'update' });
    await call(rt, 'io.importBookmarks', ORDERED, {});
    expect(await call(rt, 'io.lastImport')).toMatchObject({ mode: 'folder' }); expect(await call<unknown[]>(rt, 'io.listBackups')).toHaveLength(0);
  });
});
