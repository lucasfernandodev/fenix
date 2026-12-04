import { describe, it, expect, vi } from 'vitest';
import type { Bookmark, Group } from '@/core/types';
import type { Fetcher } from '@/modules/checks/links';
import type { ThumbJob } from '@/modules/thumbs/service';
import { imageCandidates, youtubeThumb, headOf } from '@/modules/thumbs/extract';
import { bm, call, folder, makeRuntime } from './helpers/env';

const html = (head: string) => `<!doctype html><html><head>${head}</head><body></body></html>`;
const PNG = new Uint8Array(200).fill(7);
const imgRes = (ct = 'image/png') => new Response(PNG, { status: 200, headers: { 'content-type': ct } });
const enc = vi.fn(async (b: Blob) => ({ blob: new Blob([new Uint8Array(Math.min(50, b.size))], { type: 'image/webp' }), width: 320, height: 200 }));
const wait = async (rt: Parameters<typeof call>[0]) => { for (let i = 0; i < 300; i++) { const s = await call<ThumbJob>(rt, 'thumbs.jobStatus'); if (!s.running && s.startedAt) return s; await new Promise((r) => setTimeout(r, 10)); } throw new Error('timeout'); };
const TREE = [folder('0', '', [folder('1', 'Barra', [bm('a', 'A', 'https://site.com/a'), bm('b', 'B', 'https://sem.com/b'), bm('c', 'C', 'https://ex.com/c')]), folder('2', 'Outros')])];

describe('extração', () => {
  it('ordem: og, twitter, image_src, ícones maiores primeiro, padrões; ícones são reserva', () => {
    const c = imageCandidates(html(`<link rel="icon" href="/s.png" sizes="16x16"><link rel="apple-touch-icon" href="/big.png" sizes="180x180"><meta property="og:image" content="/og.jpg"><meta name="twitter:image" content="https://cdn.x/t.jpg">`), 'https://site.com/p/q');
    expect(c.map((x) => x.url)).toEqual(['https://site.com/og.jpg', 'https://cdn.x/t.jpg', 'https://site.com/big.png', 'https://site.com/s.png', 'https://site.com/apple-touch-icon.png', 'https://site.com/favicon.ico']);
    expect(c.map((x) => x.fallback)).toEqual([false, false, true, true, true, true]);
  });
  it('não para em </head> ou <body dentro de script/comentário', () => {
    const h = `<html><head><script>var x="</head><body>";</script><!-- </head> --><meta property="og:image" content="/ok.png"></head><body>`;
    expect(headOf(h)).toContain('og:image'); expect(imageCandidates(h, 'https://a.com')[0].url).toBe('https://a.com/ok.png');
  });
  it('YouTube', () => {
    expect(youtubeThumb('https://www.youtube.com/watch?v=dQw4w9WgXcQ')).toBe('https://i.ytimg.com/vi/dQw4w9WgXcQ/hqdefault.jpg');
    expect(youtubeThumb('https://youtu.be/dQw4w9WgXcQ?t=3')).toContain('dQw4w9WgXcQ'); expect(youtubeThumb('https://youtube.com/')).toBeNull();
  });
});

describe('thumbs.* (runtime)', () => {
  const fetcher = (over: Record<string, () => Response> = {}): Fetcher => (async (u: string) => {
    if (over[u]) return over[u]();
    if (u.endsWith('.png') || u.endsWith('.jpg')) return imgRes();
    if (u === 'https://site.com/a') return new Response(html('<meta property="og:image" content="/og.png">'), { status: 200, headers: { 'content-type': 'text/html' } });
    if (u === 'https://sem.com/b') return new Response(html('<link rel="icon" href="/ic.png" sizes="32x32">'), { status: 200 });
    if (u === 'https://ex.com/c') return new Response('x', { status: 200 });
    return new Response('no', { status: 404 });
  }) as Fetcher;

  it('og → ok; só ícone → fallback (conta como falha); reaproveita por URL normalizada', async () => {
    const f = vi.fn(fetcher()); const { rt } = await makeRuntime({ tree: TREE, fetcher: f, encoder: enc });
    await call(rt, 'thumbs.start', { urls: ['https://site.com/a', 'https://sem.com/b', 'http://www.site.com/a#x'], mode: 'og', redo: 'missing' });
    const j = await wait(rt);
    expect(j).toMatchObject({ total: 2, ok: 1, fallback: 1, failed: 0 });
    const st = await call<Record<string, { status: string; source?: string }>>(rt, 'thumbs.status', ['https://site.com/a', 'https://sem.com/b', 'http://www.site.com/a#x']);
    expect(st['https://site.com/a'].status).toBe('ok'); expect(st['https://sem.com/b'].status).toBe('fallback');
    expect(st['http://www.site.com/a#x'].status).toBe('ok'); // mesma imagem
    const im = await call<Record<string, string>>(rt, 'thumbs.images', ['https://site.com/a', 'http://www.site.com/a#x', 'https://nope.com']);
    expect(im['https://site.com/a']).toMatch(/^data:image\/webp;base64,/); expect(im['http://www.site.com/a#x']).toBe(im['https://site.com/a']); expect(im['https://nope.com']).toBeUndefined();
    // "faltam": nada a refazer; "falhas": refaz só o ícone de reserva
    f.mockClear(); await call(rt, 'thumbs.start', { urls: ['https://site.com/a', 'https://sem.com/b'], mode: 'og', redo: 'missing' }); expect((await wait(rt)).total).toBe(0);
    await call(rt, 'thumbs.start', { urls: ['https://site.com/a', 'https://sem.com/b'], mode: 'og', redo: 'failed' }); expect((await wait(rt)).total).toBe(1);
  });

  it('reserva/falha nunca substitui imagem boa; captura feita não é trocada por og', async () => {
    let broken = false;
    const f = (async (u: string) => (broken ? new Response('', { status: 500 }) : fetcher()(u, {} as never))) as Fetcher;
    const capturer = vi.fn(async () => new Blob([new Uint8Array(300)], { type: 'image/jpeg' }));
    const { rt } = await makeRuntime({ tree: TREE, fetcher: f, encoder: enc, capturer });
    await call(rt, 'thumbs.start', { urls: ['https://site.com/a'], mode: 'og', redo: 'missing' }); await wait(rt);
    broken = true; await call(rt, 'thumbs.start', { urls: ['https://site.com/a'], mode: 'og', redo: 'all' }); await wait(rt);
    expect((await call<Record<string, { status: string }>>(rt, 'thumbs.status', ['https://site.com/a']))['https://site.com/a'].status).toBe('ok');
    broken = false; await call(rt, 'thumbs.start', { urls: ['https://site.com/a'], mode: 'capture', redo: 'all' }); await wait(rt);
    expect(capturer).toHaveBeenCalledTimes(1);
    expect((await call<Record<string, { source: string }>>(rt, 'thumbs.status', ['https://site.com/a']))['https://site.com/a'].source).toBe('capture');
    await call(rt, 'thumbs.start', { urls: ['https://site.com/a'], mode: 'auto', redo: 'all' }); expect((await wait(rt)).total).toBe(0);
  });

  it('auto cai na captura quando og falha; sem og nem captura = falha com motivo e tentativas', async () => {
    const capturer = vi.fn(async () => new Blob([new Uint8Array(300)], { type: 'image/jpeg' }));
    const { rt } = await makeRuntime({ tree: TREE, fetcher: fetcher(), encoder: enc, capturer });
    await call(rt, 'thumbs.start', { urls: ['https://ex.com/c', 'https://gone.com/x'], mode: 'auto', redo: 'missing' });
    expect(await wait(rt)).toMatchObject({ ok: 1, failed: 1 }); expect(capturer).toHaveBeenCalledTimes(1); // página 404 não é fotografada
    const noIcons = fetcher({ 'https://noimg.com/p': () => new Response(html(''), { status: 200 }), 'https://noimg.com/apple-touch-icon.png': () => new Response('', { status: 404 }), 'https://noimg.com/favicon.ico': () => new Response('', { status: 404 }) });
    const bad = await makeRuntime({ tree: TREE, fetcher: noIcons, encoder: enc, capturer: async () => { throw new Error('sem janela'); } });
    await call(bad.rt, 'thumbs.start', { urls: ['https://noimg.com/p'], mode: 'auto', redo: 'missing' });
    const j = await wait(bad.rt); expect(j.failed).toBe(1); expect(j.failures[0].reason).toContain('sem janela');
    await call(bad.rt, 'thumbs.start', { urls: ['https://gone.com/x'], mode: 'og', redo: 'missing' }); await wait(bad.rt);
    const st = (await call<Record<string, { attempts: string[]; status: string }>>(bad.rt, 'thumbs.status', ['https://gone.com/x']))['https://gone.com/x'];
    expect(st.status).toBe('failed'); expect(st.attempts.join('|')).toMatch(/HTTP 404/);
  });

  it('desafio anti-robô no perfil A → tenta o perfil B; guarda a última resposta', async () => {
    let n = 0;
    const f = (async (u: string, i: { headers?: Record<string, string> }) => {
      if (u === 'https://cf.com/') { n++; return i.headers ? new Response('challenge', { status: 403, headers: { 'cf-mitigated': 'challenge' } }) : new Response(html('<meta property="og:image" content="/i.png">'), { status: 200 }); }
      return imgRes();
    }) as unknown as Fetcher;
    const { rt } = await makeRuntime({ tree: TREE, fetcher: f, encoder: enc });
    await call(rt, 'thumbs.start', { urls: ['https://cf.com/'], mode: 'og', redo: 'missing' }); expect((await wait(rt)).ok).toBe(1); expect(n).toBe(2);
    const lr = await call<{ status: number; body: string } | null>(rt, 'thumbs.lastResponse', 'https://cf.com/'); expect(lr?.status).toBe(200);
  });

  it('pasta: pula excluídos, assets, hosts privados e domínios excluídos; exige permissão', async () => {
    const tree = [folder('0', '', [folder('1', 'Barra', [bm('a', 'A', 'https://site.com/a'), bm('b', 'B', 'https://ex.com/c'), bm('c', 'L', 'http://localhost:1/'), bm('d', 'D', 'https://blocked.com/x')]), folder('2', 'Outros')])];
    const f = vi.fn(fetcher());
    const { rt } = await makeRuntime({ tree, fetcher: f, encoder: enc });
    await call(rt, 'settings.update', { thumbnails: { excludedDomains: ['blocked.com'] } });
    const fid = (await call<Array<{ id: string }>>(rt, 'folders.tree'))[0].id;
    const inF = await call<Bookmark[]>(rt, 'bookmarks.inFolder', fid); await call(rt, 'checks.setExcludedMany', [inF.find((x) => x.title === 'B')!.id], true);
    await call(rt, 'thumbs.start', { folderId: fid, mode: 'og', redo: 'missing' });
    const j = await wait(rt); expect(j.total).toBe(1); expect(j.skipped).toBe(3);
    expect(f.mock.calls.map((c) => c[0] as string).some((u) => /ex\.com|localhost|blocked\.com/.test(u))).toBe(false);
    const np = await makeRuntime({ tree, fetcher: f, encoder: enc, hasHostAccess: async () => false });
    await expect(call(np.rt, 'thumbs.start', { urls: ['https://site.com/a'], mode: 'og', redo: 'all' })).rejects.toMatchObject({ code: 'PERMISSION' });
  });

  it('manual (link, nenhuma) e remoções por escopo', async () => {
    const { rt } = await makeRuntime({ tree: TREE, fetcher: fetcher(), encoder: enc });
    await call(rt, 'thumbs.setManual', 'https://x.com/1', { kind: 'link', url: 'https://cdn.com/a.png' });
    await call(rt, 'thumbs.setManual', 'https://sub.y.com/2', { kind: 'link', url: 'https://cdn.com/b.png' });
    await call(rt, 'thumbs.setManual', 'https://z.com/3', { kind: 'link', url: 'https://cdn.com/c.png' });
    await expect(call(rt, 'thumbs.setManual', 'https://x.com/1', { kind: 'link', url: 'https://cdn.com/missing' })).rejects.toThrow();
    expect((await call<{ removed: number }>(rt, 'thumbs.remove', { kind: 'domain', domain: 'y.com' })).removed).toBe(1);
    await call(rt, 'thumbs.setManual', 'https://x.com/1', { kind: 'none' });
    expect((await call<{ count: number }>(rt, 'thumbs.usage')).count).toBe(1);
    expect((await call<{ removed: number }>(rt, 'thumbs.remove', { kind: 'all' })).removed).toBe(1);
  });

  it('limite global descarta as mais antigas', async () => {
    const big = vi.fn(async () => ({ blob: new Blob([new Uint8Array(20 * 1024 * 1024)], { type: 'image/webp' }), width: 1, height: 1 }));
    const { rt } = await makeRuntime({ tree: TREE, fetcher: fetcher(), encoder: big as never });
    await call(rt, 'settings.update', { thumbnails: { maxMB: 50 } });
    for (const u of ['https://m.com/0', 'https://m.com/1', 'https://m.com/2']) { await call(rt, 'thumbs.setManual', u, { kind: 'link', url: 'https://cdn.com/a.png' }); await new Promise((r) => setTimeout(r, 3)); }
    const u = await call<{ bytes: number; count: number }>(rt, 'thumbs.usage'); expect(u.count).toBe(2);
    expect(Object.keys(await call(rt, 'thumbs.status', ['https://m.com/0', 'https://m.com/1', 'https://m.com/2']))).toEqual(['https://m.com/1', 'https://m.com/2']);
  });
});

describe('groups.*', () => {
  it('criar, validar, adicionar sem repetir, duplicar, remover itens e excluir', async () => {
    const { rt } = await makeRuntime({ tree: TREE });
    await expect(call(rt, 'groups.create', '  ', '#ffffff')).rejects.toThrow();
    const g = await call<Group>(rt, 'groups.create', 'Estudo', 'zzz'); expect(g.color).toBe('#4f8cff');
    const r = await call<{ added: number; skipped: number; group: Group }>(rt, 'groups.addItems', g.id, [{ url: 'https://a.com/x', title: 'A' }, { url: 'http://www.a.com/x#t' }, { url: 'chrome://x' }, { url: 'https://b.com' }]);
    expect(r.added).toBe(2); expect(r.skipped).toBe(2);
    const d = await call<Group>(rt, 'groups.duplicate', g.id); expect(d.items).toHaveLength(2); expect(d.items[0].id).not.toBe(r.group.items[0].id);
    expect((await call<Group>(rt, 'groups.removeItems', g.id, [r.group.items[0].id])).items).toHaveLength(1);
    expect((await call<Group>(rt, 'groups.update', g.id, { name: 'Novo', color: '#112233' })).name).toBe('Novo');
    await call(rt, 'groups.remove', d.id); expect(await call<Group[]>(rt, 'groups.list')).toHaveLength(1);
    await expect(call(rt, 'groups.update', 'nope', { name: 'x' })).rejects.toMatchObject({ code: 'NOT_FOUND' });
  });
});
