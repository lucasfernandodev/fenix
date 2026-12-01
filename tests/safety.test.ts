import { beforeEach, describe, expect, it } from 'vitest';
import { closeDb, databaseExists, deleteDatabase } from '@/database/db';
import { decideState } from '@/modules/data-safety/state';
import { newMarker } from '@/modules/data-safety/markers';
import type { InitMarker } from '@/modules/data-safety/types';
import { makeRuntime } from './helpers/env';
import { DB_NAME, DB_VERSION } from '@/core/constants';

const withData = (): InitMarker => ({ ...newMarker('o', 1, '0.1.0', 1), hadData: true, counts: { bookmarks: 5, folders: 2, tags: 0 } });
beforeEach(async () => { await deleteDatabase(); });

describe('decideState (puro)', () => {
  const probe = (o: Partial<{ existed: boolean; counts: number; missing: string[] }> = {}) => ({ existed: o.existed ?? true, missingStores: o.missing ?? [], missingIndexes: [], counts: { bookmarks: o.counts ?? 1, folders: 0, tags: 0 } });
  it('estados', () => {
    expect(decideState({ marker: null, probe: probe({ existed: false }) })).toBe('new-install');
    expect(decideState({ marker: null, probe: probe() })).toBe('healthy');
    expect(decideState({ marker: withData(), probe: probe({ existed: false }) })).toBe('missing-with-history');
    expect(decideState({ marker: withData(), probe: probe({ counts: 0 }) })).toBe('empty-unexpected');
    expect(decideState({ marker: null, probe: probe({ counts: 0 }) })).toBe('healthy'); // sem histórico, vazio é normal
    expect(decideState({ marker: withData(), probe: probe({ missing: ['tags'] }) })).toBe('schema-inconsistent');
    for (const [reason, st] of [['newer-schema', 'newer-schema'], ['migration-failed', 'migration-failed'], ['quota', 'quota'], ['open-failed', 'unreadable'], ['create-refused', 'missing-with-history']] as const)
      expect(decideState({ marker: null, failure: { reason, message: '' } })).toBe(st);
  });
  it('aceitar dados vazios libera o histórico', () => {
    expect(decideState({ marker: { ...withData(), allowCreate: true }, probe: probe({ existed: false }) })).toBe('new-install');
  });
});

describe('inicialização segura', () => {
  it('instalação nova: importa, grava o marcador e fica íntegro', async () => {
    const { rt, markers } = await makeRuntime();
    await rt.boot();
    expect(rt.safety.status().blocking).toBe(false);
    const m = markers.value!;
    expect(m.hadData).toBe(true);
    expect(m.counts).toEqual({ bookmarks: 3, folders: 3, tags: 0 });
    expect(m.events.map((e) => e.type)).toContain('init');
    expect(m.lastMigration?.to).toBe(DB_VERSION);
  });

  it('banco SUMIU depois de ter dados: não recria, bloqueia, e nada é criado', async () => {
    const { rt } = await makeRuntime({ marker: withData() });
    await rt.boot();
    const s = rt.safety.status();
    expect(s.state).toBe('missing-with-history'); expect(s.blocking).toBe(true);
    expect(await databaseExists()).toBe(false);
    const r = await rt.handle({ method: 'bookmarks.count' });
    expect(r).toMatchObject({ ok: false, error: { code: 'DATA_GUARD' } });
    expect(await databaseExists()).toBe(false); // continua sem criar
    expect(await rt.handle({ method: 'safety.status' })).toMatchObject({ ok: true });
  });

  it('banco VAZIO com histórico: bloqueia e não apaga; só CONTINUAR libera', async () => {
    const first = await makeRuntime();
    await first.rt.boot();
    // simula banco vazio: remove tudo via API de limpeza do próprio teste (sem passar pela guarda)
    const { deleteDatabase: del } = await import('@/database/db');
    await del();
    const { openDb } = await import('@/database/db');
    await openDb(); closeDb(); // cria vazio, sem marcador novo
    const { rt, markers } = await makeRuntime({ marker: first.markers.value, fresh: false });
    await rt.boot();
    expect(rt.safety.status().state).toBe('empty-unexpected');
    const r = await rt.handle({ method: 'safety.accept', args: ['errado'] });
    expect(r).toMatchObject({ ok: false, error: { code: 'INVALID' } });
    expect(rt.safety.blocked).toBe(true);
    const ok = await rt.handle({ method: 'safety.accept', args: ['CONTINUAR'] });
    expect(ok).toMatchObject({ ok: true });
    expect(rt.safety.blocked).toBe(false);
    expect(markers.value!.events.some((e) => e.type === 'accept')).toBe(true);
  });

  it('banco de versão mais nova: não mexe e informa', async () => {
    await new Promise<void>((res, rej) => { const r = indexedDB.open(DB_NAME, 99); r.onupgradeneeded = () => r.result.createObjectStore('x'); r.onsuccess = () => { r.result.close(); res(); }; r.onerror = () => rej(r.error); });
    const { rt } = await makeRuntime({ fresh: false });
    await rt.boot();
    expect(rt.safety.status().state).toBe('newer-schema');
    expect(rt.safety.blocked).toBe(true);
  });

  it('estrutura inconsistente (índice ausente) bloqueia', async () => {
    await new Promise<void>((res, rej) => {
      const r = indexedDB.open(DB_NAME, DB_VERSION);
      r.onupgradeneeded = () => { for (const s of ['bookmarks', 'folders', 'tags', 'trash', 'settings', 'meta']) r.result.createObjectStore(s, { keyPath: s === 'settings' || s === 'meta' ? 'key' : 'id' }); };
      r.onsuccess = () => { r.result.close(); res(); }; r.onerror = () => rej(r.error);
    });
    const { rt } = await makeRuntime({ fresh: false });
    await rt.boot();
    expect(rt.safety.status().state).toBe('schema-inconsistent');
  });

  it('diagnóstico só tem contagens e metadados (sem URLs)', async () => {
    const { rt } = await makeRuntime();
    await rt.boot();
    const r = await rt.handle({ method: 'safety.diagnostics' });
    expect(JSON.stringify(r)).not.toMatch(/example\.com|github\.com|mozilla/);
  });

  it('verificação de integridade acusa referência a pasta inexistente', async () => {
    const { rt } = await makeRuntime();
    await rt.boot();
    expect(await rt.safety.verifyIntegrity()).toMatchObject({ ok: true });
    const { withTx, req } = await import('@/database/db');
    await withTx(['bookmarks'], 'readwrite', (tx) => req(tx.objectStore('bookmarks').put({ id: 'x', url: 'https://x.com', folderId: 'fantasma', tags: [] })));
    const v = await rt.safety.verifyIntegrity();
    expect(v.ok).toBe(false); expect(v.problems.join()).toMatch(/pasta inexistente/);
  });
});

describe('status ao vivo', () => {
  it('refresh() devolve contagens atuais e vira "íntegro" depois de a instalação nova ter dados', async () => {
    const { rt } = await makeRuntime();
    await rt.boot();
    const s = await rt.safety.refresh();
    expect(s.state).toBe('healthy'); expect(s.counts?.bookmarks).toBe(3);
  });
});

describe('banco some com o worker ativo', () => {
  it('a próxima chamada vira DATA_GUARD (missing-with-history) e nada é recriado', async () => {
    const { rt } = await makeRuntime();
    await rt.boot();
    await new Promise<void>((res) => { const r = indexedDB.deleteDatabase(DB_NAME); r.onsuccess = r.onerror = r.onblocked = () => res(); });
    const st = await rt.handle({ method: 'safety.status' });
    expect(st).toMatchObject({ ok: true, value: { state: 'missing-with-history', blocking: true } });
    expect(await rt.handle({ method: 'bookmarks.count' })).toMatchObject({ ok: false, error: { code: 'DATA_GUARD' } });
    expect(await databaseExists()).toBe(false);
  });
});
