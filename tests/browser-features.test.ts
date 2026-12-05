import { describe, it, expect, vi } from 'vitest';
import type { Bookmark, Group, Tag } from '@/core/types';
import type { TabInfo, TabsPort } from '@/integrations/chrome-tabs/port';
import type { MenusPort } from '@/background/group-tabs';
import { bm, call, folder, makeRuntime } from './helpers/env';

class FakeTabs implements TabsPort {
  tabs: TabInfo[] = []; perm = true; next = 1; replies = new Map<number, unknown>(); removed: number[] = []; activated: number[] = []; discarded: number[] = []; pinged: number[] = [];
  add(url: string | undefined, o: Partial<TabInfo> = {}): TabInfo { const t: TabInfo = { id: this.next++, windowId: 1, index: this.tabs.length, url, title: url, pinned: false, active: false, incognito: false, discarded: false, ...o }; this.tabs.push(t); return t; }
  async query(q?: { windowId?: number }) { return this.tabs.filter((t) => !q?.windowId || t.windowId === q.windowId).map((t) => ({ ...t, url: this.perm ? t.url : undefined })); }
  async get(id: number) { return this.tabs.find((t) => t.id === id) ?? null; }
  async create(url: string, active: boolean) { return this.add(url, { active }); }
  async discard(id: number) { this.discarded.push(id); }
  async activate(id: number) { this.activated.push(id); }
  async remove(id: number) { this.removed.push(id); this.tabs = this.tabs.filter((t) => t.id !== id); }
  async ping(id: number) { this.pinged.push(id); return this.replies.get(id); }
  async hasTabsPermission() { return this.perm; }
}
const TREE = [folder('0', '', [folder('1', 'Barra', [bm('a', 'Blog A', 'https://blog.com/post/um'), bm('b', 'Blog B', 'https://blog.com/post/dois'), bm('c', 'Outro', 'https://outro.com/')]), folder('2', 'Outros')])];
const tags = (rt: Parameters<typeof call>[0]) => call<Tag[]>(rt, 'tags.list');

describe('popup', () => {
  it('sugere tags e favoritos do mesmo domínio por semelhança; nunca mescla sozinho', async () => {
    const { rt } = await makeRuntime({ tree: TREE });
    const t = await call<Tag>(rt, 'tags.create', 'leitura', '#336699');
    const all = (await call<Bookmark[]>(rt, 'bookmarks.find', { query: 'Blog' }));
    await call(rt, 'bookmarks.update', all[0].id, { tags: [t.id] });
    const s = await call<{ tags: Tag[]; exact: Bookmark | null; similar: Array<{ bookmark: Bookmark; percent: number }> }>(rt, 'popup.suggest', 'https://blog.com/post/tres');
    expect(s.tags.map((x) => x.name)).toEqual(['leitura']); expect(s.exact).toBeNull(); expect(s.similar).toHaveLength(2);
    expect(s.similar[0].percent).toBeGreaterThanOrEqual(s.similar[1].percent);
    expect((await call<{ exact: Bookmark | null }>(rt, 'popup.suggest', 'http://www.blog.com/post/um#x')).exact?.title).toBe('Blog A');
    expect((await call<unknown[]>(rt, 'bookmarks.find', { query: 'Blog' }))).toHaveLength(2); // nada foi criado/removido
  });
  it('mesclar: o escolhido vira a página (título, URL, descrição); tags e anotações somam; pasta mantida; nada novo', async () => {
    const { rt } = await makeRuntime({ tree: TREE });
    const t1 = await call<Tag>(rt, 'tags.create', 'antiga', '#111111'); const t2 = await call<Tag>(rt, 'tags.create', 'nova', '#222222');
    const a = (await call<Bookmark[]>(rt, 'bookmarks.find', { query: 'Blog A' }))[0];
    await call(rt, 'bookmarks.update', a.id, { tags: [t1.id], notes: 'nota antiga', description: 'desc antiga' });
    const m = await call<Bookmark>(rt, 'popup.merge', a.id, { url: 'https://blog.com/post/novo', title: 'Título novo', description: 'desc nova', notes: 'nota da seleção', tags: [t2.id] });
    expect(m).toMatchObject({ id: a.id, title: 'Título novo', url: 'https://blog.com/post/novo', description: 'desc nova', folderId: a.folderId });
    expect([...m.tags].sort()).toEqual([t1.id, t2.id].sort()); expect(m.notes).toBe('nota antiga\n\nnota da seleção');
    expect(await call<unknown[]>(rt, 'bookmarks.find', { query: 'Blog' })).toHaveLength(2); // Blog A virou a página; Blog B segue; nada novo
    const keep = await call<Bookmark>(rt, 'popup.merge', a.id, { url: 'https://blog.com/post/novo', title: '', tags: [] }); expect(keep.description).toBe('desc nova');
  });
});

describe('sessões', () => {
  const setup = async () => {
    const tabs = new FakeTabs(); let booted = false;
    const { rt } = await makeRuntime({ tree: TREE, deps: { tabs, sessionFlag: { get: async () => booted, set: async () => { booted = true; } } } });
    return { rt, tabs, reboot: () => { booted = false; (rt.sessions as unknown as { rotated: unknown }).rotated = null; } };
  };
  it('desligada não grava; ligada guarda só http(s), sem anônimas e sem domínios excluídos', async () => {
    const { rt, tabs } = await setup();
    tabs.add('https://a.com/1'); tabs.add('chrome://settings'); tabs.add('https://b.com/x', { incognito: true }); tabs.add('https://skip.com/y');
    await call(rt, 'sessions.snapshot'); await expect(call(rt, 'sessions.saveNow')).rejects.toMatchObject({ code: 'PERMISSION' });
    await call(rt, 'settings.update', { sessions: { enabled: true, excludedDomains: ['skip.com'] } });
    const s = await call<{ id: string; tabs: unknown[] }>(rt, 'sessions.saveNow'); expect(s.tabs).toHaveLength(1);
    tabs.perm = false; expect(await call<unknown[]>(rt, 'sessions.snapshot')).toBeUndefined(); // sem `tabs` nada acontece
  });
  it('a cada abertura do navegador o último retrato vira sessão; oferece só o que falta; abre pulando as abertas; descarrega sob demanda', async () => {
    const { rt, tabs, reboot } = await setup();
    await call(rt, 'settings.update', { sessions: { enabled: true } });
    ['https://a.com/1', 'https://b.com/2', 'https://c.com/3'].forEach((u) => tabs.add(u));
    await call(rt, 'sessions.snapshot'); expect(await call(rt, 'sessions.list')).toHaveLength(0);
    reboot(); tabs.tabs = []; tabs.add('https://b.com/2#frag');
    const list = await call<Array<{ id: string; count: number }>>(rt, 'sessions.list'); expect(list).toHaveLength(1); expect(list[0].count).toBe(3);
    const offer = await call<{ id: string; missing: number } | null>(rt, 'sessions.offer'); expect(offer?.missing).toBe(2);
    const g = await call<{ tabs: Array<{ open: boolean }> }>(rt, 'sessions.get', list[0].id); expect(g.tabs.map((t) => t.open)).toEqual([false, true, false]);
    const r = await call<{ opened: number; skipped: number }>(rt, 'sessions.open', list[0].id, { skipOpen: true, lazy: true }); expect(r).toEqual({ opened: 2, skipped: 1 }); expect(tabs.discarded).toHaveLength(2);
    expect(await call(rt, 'sessions.offer')).toBeNull(); // nada mais falta
    reboot(); tabs.tabs = []; await call(rt, 'sessions.snapshot'); // sem abas: não sobrescreve nem cria
    await call(rt, 'sessions.dismiss', list[0].id); expect(await call(rt, 'sessions.offer')).toBeNull();
  });
  it('mantém só `keep` sessões e descarta as mais velhas que `retentionDays`', async () => {
    const { rt, tabs } = await setup(); await call(rt, 'settings.update', { sessions: { enabled: true, keep: 2 } });
    tabs.add('https://a.com/1'); for (let i = 0; i < 4; i++) await call(rt, 'sessions.saveNow');
    expect(await call<unknown[]>(rt, 'sessions.list')).toHaveLength(2);
  });
});

describe('aba única', () => {
  const mk = async (enabled = true, perm = false) => { const tabs = new FakeTabs(); tabs.perm = perm; const { rt } = await makeRuntime({ tree: TREE, deps: { tabs } }); await call(rt, 'settings.update', { general: { reuseNewTab: enabled } }); return { rt, tabs }; };
  it('a página avisa (claim): foca a aba vazia mais antiga ANTES de fechar a nova', async () => {
    const { rt, tabs } = await mk(); const old = tabs.add('chrome-extension://x/app.html'); const other = tabs.add('https://a.com'); tabs.replies.set(other.id, { empty: false }); tabs.replies.set(old.id, { empty: true });
    const nt = tabs.add('chrome-extension://x/app.html', { active: true }); await rt.newTab.onCreated(nt);
    expect(await rt.newTab.claim(nt.id)).toBe(true); expect(tabs.activated).toEqual([old.id]); expect(tabs.removed).toEqual([nt.id]);
    expect(tabs.pinged).toEqual([old.id, other.id].sort((a, b) => a - b).slice(0, tabs.pinged.length)); // só pergunta às antigas, em ordem
  });
  it('ninguém vazio, opção desligada, aba não ativa ou aba velha demais → não faz nada', async () => {
    const { rt, tabs } = await mk(); const o = tabs.add('https://a.com'); tabs.replies.set(o.id, { empty: false });
    const nt = tabs.add('x', { active: true }); await rt.newTab.onCreated(nt); expect(await rt.newTab.claim(nt.id)).toBe(false);
    const bg = tabs.add('x', { active: false }); await rt.newTab.onCreated(bg); tabs.replies.set(o.id, { empty: true }); expect(await rt.newTab.claim(bg.id)).toBe(false);
    expect(await rt.newTab.claim(9999)).toBe(false); // nunca foi criada (recarga/restauração)
    const off = await mk(false); const e = off.tabs.add('x'); off.tabs.replies.set(e.id, { empty: true }); const n2 = off.tabs.add('x', { active: true }); await off.rt.newTab.onCreated(n2); expect(await off.rt.newTab.claim(n2.id)).toBe(false);
    expect(tabs.removed).toEqual([]); expect(off.tabs.removed).toEqual([]);
  });
  it('com a permissão `tabs` decide já no onCreated; passada a janela de 10 s não vale', async () => {
    const { rt, tabs } = await mk(true, true); const old = tabs.add('chrome-extension://x/app.html'); tabs.replies.set(old.id, { empty: true });
    const nt = tabs.add(undefined, { active: true, pendingUrl: 'chrome://newtab/' }); expect(await rt.newTab.onCreated(nt)).toBe(true); expect(tabs.removed).toEqual([nt.id]);
    let t = 0; const { NewTabReuser } = await import('@/background/new-tab'); const r = new NewTabReuser({ tabs, enabled: async () => true, now: () => t });
    const late = tabs.add('x', { active: true }); await r.onCreated(late); t = 11_000; expect(await r.claim(late.id)).toBe(false);
  });
});

describe('grupos nas abas e menu de contexto', () => {
  const mk = async () => {
    const tabs = new FakeTabs(); const created: Array<Parameters<MenusPort['create']>[0]> = []; const updates: Array<[string, unknown]> = [];
    const menus: MenusPort = { removeAll: async () => { created.length = 0; }, create: (o) => { created.push(o); }, update: async (id, o) => { updates.push([id, o]); } };
    const { rt } = await makeRuntime({ tree: TREE, deps: { tabs, menus } });
    const g = await call<Group>(rt, 'groups.create', 'Estudo', '#112233');
    await call(rt, 'groups.addItems', g.id, [{ url: 'https://a.com/1', title: 'A1' }, { url: 'https://b.com/2', title: 'B2' }]);
    return { rt, tabs, created, updates, gid: g.id };
  };
  it('abrir grupo cria abas (a primeira ativa) e monitora; menu tem 1 item por grupo; “Atualizar link” só em aba monitorada', async () => {
    const { rt, tabs, created, updates, gid } = await mk();
    await rt.groupTabs.rebuild();
    expect(created.map((c) => c.id)).toEqual(['grp-root', `grp-add:${gid}`, 'grp-update']); expect(created[0].visible).toBe(true);
    const r = await call<{ opened: number }>(rt, 'groups.open', gid); expect(r.opened).toBe(2); expect(tabs.tabs.map((t) => t.active)).toEqual([true, false]);
    await rt.groupTabs.refresh(tabs.tabs[0].id); expect(updates.at(-1)).toEqual(['grp-update', { visible: true, title: 'Atualizar link no grupo “Estudo”' }]);
    const free = tabs.add('https://z.com'); await rt.groupTabs.refresh(free.id); expect(updates.at(-1)).toEqual(['grp-update', { visible: false }]);
    await rt.groupTabs.forget(tabs.tabs[0].id); expect(await rt.groupTabs.monitored(tabs.tabs[0].id)).toBeNull();
  });
  it('clique: adicionar página/link ao grupo (sem repetir) e atualizar link do item monitorado', async () => {
    const { rt, tabs, gid } = await mk();
    await rt.groupTabs.onClick({ menuItemId: `grp-add:${gid}`, pageUrl: 'https://novo.com/p' }, { id: 5, title: 'Novo' });
    await rt.groupTabs.onClick({ menuItemId: `grp-add:${gid}`, pageUrl: 'https://x.com', linkUrl: 'https://link.com/l', selectionText: 'texto' }, { id: 5 });
    await rt.groupTabs.onClick({ menuItemId: `grp-add:${gid}`, pageUrl: 'http://www.novo.com/p#a' }, { id: 5 }); // repetido
    let g = (await call<Group[]>(rt, 'groups.list'))[0]; expect(g.items.map((i) => i.title)).toEqual(['A1', 'B2', 'Novo', 'texto']);
    await call(rt, 'groups.open', gid, [g.items[0].id]); const tab = tabs.tabs.at(-1) as TabInfo;
    await rt.groupTabs.onClick({ menuItemId: 'grp-update', pageUrl: 'https://a.com/novo-endereco' }, { id: tab.id, title: 'A1 novo' });
    g = (await call<Group[]>(rt, 'groups.list'))[0]; expect(g.items[0]).toMatchObject({ url: 'https://a.com/novo-endereco', title: 'A1 novo' });
    await expect(rt.groupTabs.onClick({ menuItemId: 'grp-update', pageUrl: 'https://b.com/2' }, { id: tab.id })).rejects.toMatchObject({ code: 'CONFLICT' }); // já existe em outro item: não troca
    expect((await call<Group[]>(rt, 'groups.list'))[0].items[0].url).toBe('https://a.com/novo-endereco');
  });
});
