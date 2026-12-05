import { describe, it, expect, vi } from 'vitest';
import type { Bookmark, Folder, Tag } from '@/core/types';
import { checkLink, classifyResponse, isBotChallenge, selectCheckable, runChecks, clip, type Fetcher } from '@/modules/checks/links';

const O = { timeoutMs: 500, allowPrivate: false };
const res = (status: number, headers: Record<string, string> = {}, url = '', redirected = false) => { const r = new Response(null, { status: status === 204 ? 204 : status, headers }); Object.defineProperty(r, 'url', { value: url }); Object.defineProperty(r, 'redirected', { value: redirected }); return r; };
const B = (url: string, o: Partial<Bookmark> = {}): Bookmark => ({ id: url, title: url, url, domain: '', folderId: 'f', tags: [], createdAt: 1, updatedAt: 1, position: 0, metadata: {}, ...o });
const seq = (...steps: Array<Response | Error>): Fetcher & { calls: string[] } => { const calls: string[] = []; const f = (async (u: string, i: { method: string; mode: string }) => { calls.push(`${i.method}:${i.mode}:${u}`); const s = steps.shift(); if (!s) throw new Error('fim'); if (s instanceof Error) throw s; return s; }) as unknown as Fetcher & { calls: string[] }; f.calls = calls; return f; };

describe('verificador de links', () => {
  it('HEAD 200 → funcionando, uma tentativa', async () => {
    const r = await checkLink(B('https://a.com'), seq(res(200)), O);
    expect(r.state).toBe('ok'); expect(r.attempts).toEqual(['HEAD']);
  });
  it('HEAD 404 é confirmado por GET; 404 vira quebrado e GET 200 salva', async () => {
    expect((await checkLink(B('https://a.com'), seq(res(404), res(404)), O)).state).toBe('broken');
    const r = await checkLink(B('https://a.com'), seq(res(405), res(200)), O);
    expect(r.state).toBe('ok'); expect(r.attempts).toEqual(['HEAD', 'GET']);
  });
  it('5xx tenta de novo e registra', async () => {
    const r = await checkLink(B('https://a.com'), seq(res(500), res(500), res(200)), O);
    expect(r.state).toBe('ok'); expect(r.attempts).toEqual(['HEAD', 'GET', 'GET-retry']);
    expect((await checkLink(B('https://a.com'), seq(res(500), res(500), res(500)), O)).state).toBe('server');
  });
  it('403/429/desafio NÃO é quebrado', async () => {
    expect((await checkLink(B('https://a.com'), seq(res(403), res(403)), O)).state).toBe('blocked');
    expect((await checkLink(B('https://a.com'), seq(res(429), res(429)), O)).state).toBe('blocked');
    const cf = { 'cf-mitigated': 'challenge' };
    expect(isBotChallenge(res(403, cf))).toBe(true);
    expect(classifyResponse(res(404, { 'x-amzn-waf-action': 'challenge' }), 'u').state).toBe('blocked');
    expect(classifyResponse(res(503, { server: 'cloudflare' }), 'u').state).toBe('blocked');
    expect(classifyResponse(res(404, { server: 'nginx' }), 'u').state).toBe('broken');
  });
  it('redirecionado guarda a URL final', async () => {
    const r = await checkLink(B('https://a.com/x'), seq(res(200, {}, 'https://a.com/y', true)), O);
    expect(r.state).toBe('redirected'); expect(r.finalUrl).toBe('https://a.com/y');
  });
  it('destino final privado é bloqueado, salvo opção', async () => {
    const mk = () => seq(res(200, {}, 'http://192.168.0.1/admin', true));
    expect((await checkLink(B('https://a.com/x'), mk(), O)).state).toBe('blocked');
    expect((await checkLink(B('https://a.com/x'), mk(), { ...O, allowPrivate: true })).state).toBe('redirected');
  });
  it('falha de rede: retry, depois no-cors, depois inacessível', async () => {
    const e = new TypeError('net');
    const r = await checkLink(B('https://a.com'), seq(e, e, e, e), O);
    expect(r.state).toBe('unreachable'); expect(r.attempts).toEqual(['HEAD', 'GET', 'GET-retry', 'no-cors']);
    const ok = await checkLink(B('https://a.com'), seq(e, e, e, res(0 === 0 ? 200 : 200)), O);
    expect(ok.state).toBe('ok'); expect(ok.attempts.at(-1)).toBe('no-cors');
  });
  it('http falho tenta https', async () => {
    const e = new TypeError('net');
    const f = seq(e, e, e, e, res(200, {}, 'https://a.com/'));
    const r = await checkLink(B('http://a.com/'), f, O);
    expect(r.attempts.at(-1)).toBe('https'); expect(r.finalUrl).toBe('https://a.com/'); expect(r.state).toBe('redirected');
  });
  it('tempo esgotado aborta', async () => {
    const slow: Fetcher = (_u, i) => new Promise((_, rej) => i.signal.addEventListener('abort', () => rej(new Error('abort'))));
    const r = await checkLink(B('https://a.com'), slow, { ...O, timeoutMs: 20 });
    expect(r.state).toBe('unreachable');
  });
});

describe('quem nunca gera requisição', () => {
  const folders = new Map<string, Folder>([['f', { id: 'f', name: 'F', parentId: null, position: 0 } as Folder], ['fx', { id: 'fx', name: 'X', parentId: 'f', position: 0, excluded: true } as Folder], ['fy', { id: 'fy', name: 'Y', parentId: 'fx', position: 0 } as Folder]]);
  const tags = new Map<string, Tag>([['t-resources', { id: 't-resources', name: 'resources', system: 'resources' } as Tag]]);
  const ctx = { folders, tags, skipAssets: true, allowPrivate: false, skipExcluded: true };
  const list = [B('https://ok.com'), B('https://ex.com', { excluded: true }), B('https://infolder.com', { folderId: 'fy' }), B('https://asset.com/a.png', { tags: ['t-resources'] }), B('http://localhost:3000'), B('chrome://x')];
  it('seleção', () => {
    const s = selectCheckable(list, ctx);
    expect(s.run.map((b) => b.url)).toEqual(['https://ok.com']);
    expect(s.skippedExcluded).toHaveLength(3); expect(s.skippedPrivate).toHaveLength(1);
  });
  it('asset volta a ser verificado com a opção global desligada; "pular excluídos" desligado verifica tudo', () => {
    expect(selectCheckable(list, { ...ctx, skipAssets: false }).run.map((b) => b.url)).toContain('https://asset.com/a.png');
    expect(selectCheckable(list, { ...ctx, skipExcluded: false }).run).toHaveLength(4);
  });
  it('runChecks nunca chama fetch para excluídos', async () => {
    const f = vi.fn(async () => res(200));
    const out: string[] = [];
    await runChecks(selectCheckable(list, ctx).run, f as unknown as Fetcher, O, 4, (r) => { out.push(r.url); });
    expect(f).toHaveBeenCalledTimes(1); expect(out).toEqual(['https://ok.com']);
  });
  it('clip', () => { expect(clip('a'.repeat(40))).toBe('a'.repeat(32) + '...'); expect(clip('curto')).toBe('curto'); });
});
