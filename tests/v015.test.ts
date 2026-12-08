import { describe, it, expect, vi } from 'vitest';
import { reloadState } from '@/core/extension-state';
import { PROCESSES, endsOnLeave } from '@/modules/processes/registry';
import { ProcessService, LOG_MAX, type JobLike, type Kv } from '@/modules/processes/service';
import { DEFAULT_SETTINGS as DEFAULTS, sanitizeSettings } from '@/modules/settings/registry';
import { settingsBlock } from '@/modules/thumbs/service';
import { pruneDone, DONE_TTL_MS } from '@/components/ProcessDock';
import { bm, call, folder, makeRuntime } from './helpers/env';
import type { ThumbPlan } from '@/modules/thumbs/service';

const idle: JobLike = { running: false, done: 0, total: 0, startedAt: 0 };
const memKv = (): Kv & { data: Map<string, unknown> } => { const data = new Map<string, unknown>(); return { data, get: async <V,>(k: string) => data.get(k) as V | undefined, put: async (k: string, v: unknown) => { data.set(k, v); } }; };
const settingsOf = (over: Record<string, unknown> = {}) => async () => ({ ...DEFAULTS, processes: { ...DEFAULTS.processes, ...over } }) as typeof DEFAULTS;
function make(over: Record<string, unknown> = {}, kv = memKv(), instance = 'A') {
  const jobs: Record<string, JobLike> = { thumbs: { ...idle }, links: { ...idle }, classifier: { ...idle } };
  const cancelled: string[] = [];
  const src = (id: string) => ({ status: () => jobs[id], cancel: () => { cancelled.push(id); jobs[id] = { ...jobs[id], running: false, cancelled: true }; } });
  let t = 1000;
  const svc = new ProcessService({ settings: settingsOf(over), now: () => (t += 10), kv, instance, sources: { thumbs: src('thumbs'), links: src('links'), classifier: src('classifier') } });
  return { svc, jobs, cancelled, kv };
}

describe('recarregar a extensão', () => {
  const base = { bundle: '0.15.0', manifest: '0.15.0' };
  it('tudo igual: nada a fazer', () => expect(reloadState({ ...base, worker: '0.15.0' }).needed).toBe(false));
  it('arquivos novos, navegador no manifesto antigo: nova versão', () => { const r = reloadState({ bundle: '0.15.0', manifest: '0.14.1', worker: '0.14.1' }); expect(r).toMatchObject({ needed: true, reason: 'new-version' }); expect(r.text).toContain('0.14.1'); });
  it('página e serviço em versões diferentes: incompatível', () => expect(reloadState({ ...base, worker: '0.14.1' })).toMatchObject({ needed: true, reason: 'incompatible' }));
  it('serviço recusou um método: incompatível', () => expect(reloadState({ ...base, apiMismatch: true }).reason).toBe('incompatible'));
  it('atualização baixada e pendente', () => expect(reloadState({ ...base, pending: '0.16.0' })).toMatchObject({ needed: true, reason: 'update-pending' }));
  it('pendente igual à versão em uso não alerta', () => expect(reloadState({ ...base, pending: '0.15.0' }).needed).toBe(false));
});

describe('processos em segundo plano', () => {
  it('registro: cada processo tem o sinalizador e há ao menos um que não roda em segundo plano', () => {
    expect(PROCESSES.every((p) => typeof p.background === 'boolean')).toBe(true);
    expect(PROCESSES.find((p) => p.id === 'thumbs')?.background).toBe(true);
    expect(PROCESSES.find((p) => p.id === 'links')?.background).toBe(true);
    expect(PROCESSES.some((p) => !p.background)).toBe(true);
  });
  it('endsOnLeave: opção desligada ou processo sem suporte', () => {
    expect(endsOnLeave({ background: true }, true)).toBe(false);
    expect(endsOnLeave({ background: true }, false)).toBe(true);
    expect(endsOnLeave({ background: false }, true)).toBe(true);
  });
  it('opções: padrão, tipo e sanitização', () => {
    expect(DEFAULTS.processes).toMatchObject({ background: true, log: true, dockPosition: 'bottom-right' });
    expect(DEFAULTS.thumbnails.captureWait).toBe('load');
    const s = sanitizeSettings({ processes: { background: 'x', dockPosition: 'meio', log: false }, thumbnails: { captureWait: 'nunca' } } as never);
    expect(s.processes).toMatchObject({ background: true, dockPosition: 'bottom-right', log: false });
    expect(s.thumbnails.captureWait).toBe('load');
    expect(sanitizeSettings({ processes: { dockPosition: 'top-left' }, thumbnails: { captureWait: 'timeout' } } as never)).toMatchObject({ processes: { dockPosition: 'top-left' }, thumbnails: { captureWait: 'timeout' } });
  });
  it('worker morto no meio: marcador de outra instância vira registro "interrompido"', async () => {
    const kv = memKv();
    const a = make({}, kv, 'A'); a.jobs.thumbs = { running: true, done: 7, total: 20, startedAt: 5 }; await a.svc.sync();
    expect(kv.data.get('processRun:thumbs')).toMatchObject({ instance: 'A', done: 7, total: 20 });
    const b = make({}, kv, 'B'); await b.svc.sync(); // nova vida do worker: nada rodando
    const log = await b.svc.log();
    expect(log).toHaveLength(1); expect(log[0]).toMatchObject({ process: 'thumbs', kind: 'interrupted', done: 7, total: 20 });
    expect(kv.data.get('processRun:thumbs')).toBeNull();
    await b.svc.sync(); expect(await b.svc.log()).toHaveLength(1); // não repete
  });
  it('terminar ou cancelar normalmente não gera registro', async () => {
    const m = make(); m.jobs.links = { running: true, done: 1, total: 3, startedAt: 1 }; await m.svc.sync();
    m.jobs.links = { running: false, done: 3, total: 3, startedAt: 1, finishedAt: 9 }; await m.svc.sync();
    expect(await m.svc.log()).toEqual([]); expect(m.kv.data.get('processRun:links')).toBeNull();
  });
  it('processes.log desligado: nada é registrado', async () => {
    const kv = memKv(); const a = make({}, kv, 'A'); a.jobs.thumbs = { running: true, done: 1, total: 2, startedAt: 1 }; await a.svc.sync();
    const b = make({ log: false }, kv, 'B'); await b.svc.sync(); expect(await b.svc.log()).toEqual([]);
  });
  it('registro limitado e "limpar"', async () => {
    const m = make({ background: false });
    for (let i = 0; i < LOG_MAX + 5; i++) { m.jobs.thumbs = { running: true, done: i, total: 99, startedAt: 1 }; await m.svc.onLeft(); m.jobs.thumbs = { ...idle }; }
    expect((await m.svc.log()).length).toBe(LOG_MAX); await m.svc.clearLog(); expect(await m.svc.log()).toEqual([]);
  });
  it('saída do usuário: encerra só o que termina ao sair (opção ligada: só o que não tem suporte)', async () => {
    const on = make(); on.jobs.thumbs = { running: true, done: 1, total: 5, startedAt: 1 }; on.jobs.classifier = { running: true, done: 2, total: 9, startedAt: 1 };
    expect(await on.svc.onLeft()).toEqual(['classifier']); expect(on.cancelled).toEqual(['classifier']);
    const off = make({ background: false }); off.jobs.thumbs = { running: true, done: 1, total: 5, startedAt: 1 }; off.jobs.links = { running: true, done: 1, total: 5, startedAt: 1 };
    expect((await off.svc.onLeft()).sort()).toEqual(['links', 'thumbs']);
    expect((await off.svc.log()).map((e) => e.kind)).toEqual(['left', 'left']);
  });
  it('status junta tudo e cancel rejeita id desconhecido', async () => {
    const m = make(); const st = await m.svc.status();
    expect(st.map((s) => s.id)).toEqual(PROCESSES.map((p) => p.id)); expect(st.find((s) => s.id === 'classifier')?.background).toBe(false);
    expect(() => m.svc.cancel('nada')).toThrow();
  });
  it('concluídos ficam 1 minuto na lista', () => {
    const l = [{ id: 'thumbs' as const, label: 'x', total: 3, finishedAt: 1000 }];
    expect(pruneDone(l, 1000 + DONE_TTL_MS - 1)).toBe(l);
    expect(pruneDone(l, 1000 + DONE_TTL_MS)).toEqual([]);
  });
});

describe('miniaturas: captura e ignorados pelas configurações', () => {
  const TREE = [folder('0', '', [folder('1', 'Barra', [bm('a', 'A', 'https://site.com/a'), bm('p', 'P', 'http://localhost:3000/x'), bm('d', 'D', 'https://bloqueado.com/y')])])];
  it('settingsBlock', () => {
    expect(settingsBlock('http://192.168.0.5/a', { allowPrivateHosts: false, excludedDomains: [] })).toBe('private');
    expect(settingsBlock('http://192.168.0.5/a', { allowPrivateHosts: true, excludedDomains: [] })).toBeNull();
    expect(settingsBlock('https://sub.bloqueado.com/a', { allowPrivateHosts: true, excludedDomains: ['bloqueado.com'] })).toBe('domain');
  });
  it('plan informa os ignorados (um site só) e não os conta como fila', async () => {
    const { rt } = await makeRuntime({ tree: TREE });
    await call(rt, 'settings.update', { thumbnails: { excludedDomains: ['bloqueado.com'], allowPrivateHosts: false } });
    const one = await call<ThumbPlan>(rt, 'thumbs.plan', { urls: ['http://localhost:3000/x'] });
    expect(one).toMatchObject({ total: 0 }); expect(one.blocked).toEqual([expect.objectContaining({ reason: 'private' })]);
    const dom = await call<ThumbPlan>(rt, 'thumbs.plan', { urls: ['https://bloqueado.com/y'] });
    expect(dom.blocked[0].reason).toBe('domain');
    const ok = await call<ThumbPlan>(rt, 'thumbs.plan', { urls: ['https://site.com/a'] }); expect(ok).toMatchObject({ total: 1, blocked: [] });
  });
  it('captura recebe o modo e a espera escolhidos na janela; sem escolha vale a configuração', async () => {
    const capturer = vi.fn(async (..._a: unknown[]) => new Blob([new Uint8Array(300)], { type: 'image/jpeg' }));
    const enc = vi.fn(async (b: Blob) => ({ blob: new Blob([new Uint8Array(Math.min(50, b.size))], { type: 'image/webp' }), width: 320, height: 200 }));
    const { rt } = await makeRuntime({ tree: TREE, encoder: enc, capturer });
    const wait = async () => { for (let i = 0; i < 300; i++) { const s = await call<{ running: boolean; startedAt: number }>(rt, 'thumbs.jobStatus'); if (!s.running && s.startedAt) return; await new Promise((r) => setTimeout(r, 10)); } };
    await call(rt, 'thumbs.start', { urls: ['https://site.com/a'], mode: 'capture', redo: 'all', captureWait: 'timeout', captureDelayMs: 3000 }); await wait();
    expect([capturer.mock.calls[0][1], capturer.mock.calls[0][3]]).toEqual([3000, 'timeout']);
    await call(rt, 'settings.update', { thumbnails: { captureWait: 'timeout', captureDelayMs: 900 } });
    await call(rt, 'thumbs.start', { urls: ['https://site.com/a'], mode: 'capture', redo: 'all' }); await wait();
    expect([capturer.mock.calls[1][1], capturer.mock.calls[1][3]]).toEqual([900, 'timeout']);
    await call(rt, 'thumbs.start', { urls: ['https://site.com/a'], mode: 'capture', redo: 'all', captureWait: 'load', captureDelayMs: 99999 }); await wait();
    expect([capturer.mock.calls[2][1], capturer.mock.calls[2][3]]).toEqual([8000, 'load']); // limitado a 8 s
  });
});
