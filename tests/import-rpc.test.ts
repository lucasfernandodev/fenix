import { beforeEach, describe, expect, it } from 'vitest';
import { deleteDatabase } from '@/database/db';
import { makeRuntime } from './helpers/env';

beforeEach(async () => { await deleteDatabase(); });

describe('leitura inicial', () => {
  it('cria pastas de topo, subpastas e favoritos; descarta URL insegura', async () => {
    const { rt } = await makeRuntime();
    const tree = (await rt.handle({ method: 'folders.tree' })) as { ok: true; value: Array<{ name: string; bookmarkCount: number; children: Array<{ name: string }> }> };
    expect(tree.value.map((f) => f.name)).toEqual(['Barra de favoritos', 'Outros favoritos']);
    expect(tree.value[0].bookmarkCount).toBe(1); // 'Ruim' (javascript:) foi descartado
    expect(tree.value[0].children.map((c) => c.name)).toEqual(['Docs']);
    expect(await rt.handle({ method: 'bookmarks.count' })).toEqual({ ok: true, value: 3 });
  });
  it('é idempotente: rodar de novo não duplica', async () => {
    const { rt } = await makeRuntime();
    await rt.boot();
    const again = await rt.engine.reconcile();
    expect(again).toMatchObject({ created: 0, updated: 0, removed: 0 });
    expect(await rt.handle({ method: 'bookmarks.count' })).toEqual({ ok: true, value: 3 });
  });
  it('os ids internos são UUIDs e os nativos ficam associados', async () => {
    const { rt } = await makeRuntime();
    const docs = ((await rt.handle({ method: 'folders.tree' })) as never as { value: Array<{ children: Array<{ id: string }> }> }).value[0].children[0];
    expect(docs.id).toMatch(/^[0-9a-f-]{36}$/);
    const items = (await rt.handle({ method: 'bookmarks.inFolder', args: [docs.id] })) as { value: Array<{ chromeBookmarkId: string; domain: string }> };
    expect(items.value[0]).toMatchObject({ chromeBookmarkId: expect.any(String), domain: 'developer.mozilla.org' });
  });
});

describe('RPC', () => {
  it('métodos inválidos ou perigosos são recusados', async () => {
    const { rt } = await makeRuntime();
    for (const m of ['nada.nada', 'app.__proto__', '__proto__.x', 'constructor.constructor', 'app', 'app.status.extra', '../x.y', 'settings.get.call']) {
      const r = await rt.handle({ method: m });
      expect(r.ok, m).toBe(false);
    }
  });
  it('settings: grava, valida e persiste', async () => {
    const { rt } = await makeRuntime();
    const r = (await rt.handle({ method: 'settings.update', args: [{ appearance: { theme: 'light' }, sync: { reconcileMinutes: 1 } }] })) as { value: { appearance: { theme: string }; sync: { reconcileMinutes: number } } };
    expect(r.value.appearance.theme).toBe('light'); expect(r.value.sync.reconcileMinutes).toBe(30);
    rt.settings.invalidate();
    expect(((await rt.handle({ method: 'settings.get' })) as { value: { appearance: { theme: string } } }).value.appearance.theme).toBe('light');
  });
  it('apagar tudo exige APAGAR e recomeça pela leitura inicial', async () => {
    const { rt } = await makeRuntime();
    expect(await rt.handle({ method: 'data.clear', args: ['x'] })).toMatchObject({ ok: false });
    expect(await rt.handle({ method: 'data.clear', args: ['APAGAR'] })).toMatchObject({ ok: true });
    expect(await rt.handle({ method: 'bookmarks.count' })).toEqual({ ok: true, value: 3 });
  });
});
