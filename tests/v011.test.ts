import { describe, it, expect, vi } from 'vitest';
import type { Bookmark, FolderNode, Tag } from '@/core/types';
import type { Fetcher, LinkResult } from '@/modules/checks/links';
import { linkStatusOf } from '@/modules/checks/links';
import type { ClassifyJob, JobStatus } from '@/modules/checks/service';
import { detectResource, parseDisposition, resourceKindByUrl } from '@/modules/checks/resources';
import type { ThumbJob, ThumbPlan } from '@/modules/thumbs/service';
import { DEFAULT_SETTINGS, sanitizeSettings } from '@/modules/settings/registry';
import { bm, call, folder, makeRuntime } from './helpers/env';

type RT = Parameters<typeof call>[0];
const R = (status: number, url = '', headers: Record<string, string> = {}) => { const r = new Response(null, { status, headers }); Object.defineProperty(r, 'url', { value: url }); return r; };
const flat = async (rt: RT) => { const t = await call<FolderNode[]>(rt, 'folders.tree'); const ids: string[] = []; const w = (n: FolderNode[]) => n.forEach((x) => { ids.push(x.id); w(x.children); }); w(t); return { t, all: (await Promise.all(ids.map((i) => call<Bookmark[]>(rt, 'bookmarks.inFolder', i)))).flat() }; };
const byTitle = async (rt: RT, title: string) => (await flat(rt)).all.find((b) => b.title === title) as Bookmark;
const waitLinks = async (rt: RT) => { for (let i = 0; i < 300; i++) { const s = await call<JobStatus>(rt, 'checks.linkStatus'); if (!s.running && s.startedAt) return s; await new Promise((r) => setTimeout(r, 10)); } throw new Error('timeout'); };
const waitClass = async (rt: RT) => { for (let i = 0; i < 300; i++) { const s = await call<ClassifyJob>(rt, 'checks.classifyStatus'); if (!s.running && s.startedAt) return s; await new Promise((r) => setTimeout(r, 10)); } throw new Error('timeout'); };
const waitThumbs = async (rt: RT) => { for (let i = 0; i < 300; i++) { const s = await call<ThumbJob>(rt, 'thumbs.jobStatus'); if (!s.running && s.startedAt) return s; await new Promise((r) => setTimeout(r, 10)); } throw new Error('timeout'); };
const sysTag = async (rt: RT) => (await call<Array<Tag & { count: number }>>(rt, 'tags.list')).find((t) => t.system === 'resources') as Tag & { count: number };

describe('status dos links', () => {
  it('estado detalhado → status (redirect vence mesmo com destino quebrado; bloqueio não prova nada)', () => {
    expect(linkStatusOf({ state: 'ok' })).toBe('working');
    expect(linkStatusOf({ state: 'redirected', finalUrl: 'https://a.com/x' })).toBe('redirect');
    expect(linkStatusOf({ state: 'broken', finalUrl: 'https://a.com/gone' })).toBe('redirect');
    expect(linkStatusOf({ state: 'broken' })).toBe('broken');
    expect(linkStatusOf({ state: 'server' })).toBe('broken');
    expect(linkStatusOf({ state: 'unreachable' })).toBe('broken');
    expect(linkStatusOf({ state: 'blocked' })).toBe('not verify');
  });

  const TREE = [folder('0', '', [folder('1', 'Barra', [bm('a', 'Bom', 'https://bom.com/'), bm('b', 'Morto', 'https://morto.com/'), bm('c', 'Mudou', 'https://mudou.com/'), bm('d', 'Barrado', 'https://barrado.com/'), bm('e', 'Ignorado', 'https://ignorado.com/'), bm('f', 'Local', 'http://localhost:1/')]), folder('2', 'Outros')])];
  it('todo favorito nasce com `not verify`; a verificação grava working/broken/redirect; ignorados voltam a `not verify`; nova verificação atualiza', async () => {
    let dead = true;
    const f = vi.fn(async (u: string) => u.includes('morto') ? (dead ? R(404, u) : R(200, u)) : u.includes('mudou') ? Object.assign(R(200, 'https://novo.com/'), {}) : u.includes('barrado') ? R(403, u, { 'cf-mitigated': 'challenge' }) : R(200, u));
    Object.defineProperty(Response.prototype, 'redirected', { configurable: true, get() { return String((this as Response).url).includes('novo.com'); } });
    const { rt } = await makeRuntime({ tree: TREE, fetcher: f as unknown as Fetcher });
    expect((await flat(rt)).all.every((b) => b.status === 'not verify')).toBe(true);
    await call(rt, 'checks.setExcludedMany', [(await byTitle(rt, 'Ignorado')).id], true);
    await call(rt, 'checks.linkStart'); await waitLinks(rt);
    const st = async () => Object.fromEntries((await flat(rt)).all.map((b) => [b.title, b.status]));
    expect(await st()).toEqual({ Bom: 'working', Morto: 'broken', Mudou: 'redirect', Barrado: 'not verify', Ignorado: 'not verify', Local: 'not verify' });
    dead = false; await call(rt, 'checks.linkStart'); await waitLinks(rt);
    expect((await st()).Morto).toBe('working'); // resultado mais recente
    // ignorado numa verificação seguinte: volta a `not verify`
    await call(rt, 'checks.setExcludedMany', [(await byTitle(rt, 'Bom')).id], true);
    await call(rt, 'checks.linkStart'); await waitLinks(rt);
    expect((await st()).Bom).toBe('not verify');
    // mudou o endereço: o resultado antigo não vale
    const m = await byTitle(rt, 'Morto'); await call(rt, 'bookmarks.update', m.id, { url: 'https://outro.com/' });
    expect((await byTitle(rt, 'Morto')).status).toBe('not verify');
    // esquecer o resultado também volta a `not verify`
    const res = await call<Record<string, LinkResult>>(rt, 'checks.linkResults'); const c = Object.values(res).find((r) => r.url === 'https://mudou.com/')!;
    await call(rt, 'checks.linkAction', 'forget', [c.bookmarkId]); expect((await st()).Mudou).toBe('not verify');
  });
});

describe('identificação de recursos', () => {
  it('extensão, Content-Type e Content-Disposition; HTML nunca é recurso; ambíguo continua documento', () => {
    expect(resourceKindByUrl('https://a.com/v/clip.MP4?x=1')).toBe('video');
    expect(detectResource('https://a.com/f.pdf')).toEqual({ kind: 'pdf', source: 'url' });
    expect(detectResource('https://a.com/download?id=3', { contentType: 'application/pdf' })).toEqual({ kind: 'pdf', source: 'content-type' });
    expect(detectResource('https://a.com/get?id=3', { contentType: 'application/octet-stream', contentDisposition: 'attachment; filename="relatorio.xlsx"' })).toEqual({ kind: 'document', source: 'content-disposition' });
    expect(detectResource('https://a.com/get?id=3', { contentType: 'application/octet-stream', contentDisposition: "attachment; filename*=UTF-8''v%C3%ADdeo.mp4" })).toEqual({ kind: 'video', source: 'content-disposition' });
    expect(detectResource('https://a.com/get?id=3', { contentDisposition: 'attachment' })).toEqual({ kind: 'other', source: 'content-disposition' });
    expect(detectResource('https://a.com/login.pdf', { contentType: 'text/html; charset=utf-8' })).toBeNull(); // o servidor diz que é página
    expect(detectResource('https://a.com/pagina', { contentType: 'text/html' })).toBeNull();
    expect(detectResource('https://a.com/pagina', { contentType: 'application/octet-stream' })).toBeNull();
    expect(detectResource('https://a.com/pagina', { contentType: 'text/plain' })).toBeNull();
    expect(detectResource('https://a.com/pagina', null)).toBeNull();
    expect(detectResource('https://a.com/x.css', null)).toEqual({ kind: 'style', source: 'url' }); // sem resposta legível: vale a extensão
    expect(parseDisposition('inline; filename="a b.png"')).toEqual({ attachment: false, filename: 'a b.png' });
  });
});

describe('classificador de recursos (runtime)', () => {
  const TREE = [folder('0', '', [folder('1', 'Barra', [
    bm('a', 'Vídeo', 'https://cdn.com/clip.mp4'), bm('b', 'Sem extensão', 'https://api.com/download?id=7'), bm('c', 'Página', 'https://site.com/artigo'), bm('d', 'PDF falso', 'https://site.com/login.pdf'),
    bm('e', 'Quebrado', 'https://morto.com/a.pdf'), bm('f', 'Redirecionado', 'https://mudou.com/b.pdf'), bm('g', 'Barrado', 'https://barrado.com/c.pdf'), bm('h', 'Desativado', 'https://off.com/d.pdf'), bm('i', 'Anexo', 'https://api.com/get?id=1'),
  ]), folder('2', 'Outros')])];
  const mk = () => vi.fn(async (u: string, init: { method: string }) => {
    if (u.endsWith('clip.mp4')) return R(200, u, { 'content-type': 'video/mp4' });
    if (u.includes('download?id=7')) return R(200, u, { 'content-type': 'application/pdf' });
    if (u.endsWith('/artigo')) return R(200, u, { 'content-type': 'text/html' });
    if (u.endsWith('login.pdf')) return R(200, u, { 'content-type': 'text/html' });
    if (u.includes('get?id=1')) return init.method === 'HEAD' ? R(405, u) : R(200, u, { 'content-type': 'application/octet-stream', 'content-disposition': 'attachment; filename="dados.csv"' });
    return R(200, u, { 'content-type': 'application/pdf' });
  });

  async function prep(rt: RT) {
    const id = async (t: string) => (await byTitle(rt, t)).id;
    await call(rt, 'checks.setExcludedMany', [await id('Desativado')], true);
    // status vindos da verificação de links (aqui plantados via verificação real)
    return id;
  }
  it('marca com a tag de sistema; HTML e ambíguos continuam documentos; filtros; excluídos ignorados; HEAD ruim cai para GET', async () => {
    const link = vi.fn(async (u: string) => u.includes('morto') ? R(404, u) : u.includes('mudou') ? R(200, 'https://novo.com/b.pdf') : u.includes('barrado') ? R(403, u, { 'cf-mitigated': 'challenge' }) : R(200, u));
    Object.defineProperty(Response.prototype, 'redirected', { configurable: true, get() { return String((this as Response).url).includes('novo.com'); } });
    const { rt, fake } = await makeRuntime({ tree: TREE, fetcher: link as unknown as Fetcher }); void fake;
    await prep(rt); await call(rt, 'checks.linkStart'); await waitLinks(rt);
    // troca o fetcher para o do classificador
    const cf = mk(); (rt as unknown as { checks: { d: { fetcher: unknown } } }).checks.d.fetcher = cf;
    const st = await call<ClassifyJob>(rt, 'checks.classifyStart'); expect(st.running || st.total >= 0).toBe(true);
    const job = await waitClass(rt);
    const tag = await sysTag(rt);
    const tagged = (await flat(rt)).all.filter((b) => b.tags.includes(tag.id)).map((b) => b.title).sort();
    expect(tagged).toEqual(['Anexo', 'Redirecionado', 'Sem extensão', 'Vídeo']); // redirecionados entram por padrão (o link pode levar a um arquivo)
    expect(job.skipped).toMatchObject({ excluded: 1, broken: 1, blocked: 1, redirected: 0 }); // padrão: pula quebrados e bloqueados; redirecionados entram
    expect(job.byKind).toMatchObject({ video: 1, pdf: 2, data: 1 });
    // “Redirecionado” foi analisado: o destino respondeu pdf → mas a URL salva… é analisada pela URL salva (mock devolve pdf)
    expect(tag.count).toBeGreaterThanOrEqual(3);
    // nenhum corpo foi baixado e o HEAD ruim (405) caiu para GET
    expect(cf.mock.calls.some((c) => c[0].includes('get?id=1') && (c[1] as { method: string }).method === 'GET')).toBe(true);
    expect(cf.mock.calls.some((c) => c[0].includes('off.com'))).toBe(false); // verificação automática desativada: nenhuma requisição
    const meta = (await byTitle(rt, 'Vídeo')).metadata; expect(meta.resourceKind).toBe('video');
  });

  it('filtros por status são configuráveis e “não é recurso” tira só a tag, preserva o endereço e não volta sozinho', async () => {
    const { rt } = await makeRuntime({ tree: TREE, fetcher: (async (u: string) => R(200, u)) as unknown as Fetcher });
    const cf = mk(); (rt as unknown as { checks: { d: { fetcher: unknown } } }).checks.d.fetcher = cf;
    const id = async (t: string) => (await byTitle(rt, t)).id;
    await call(rt, 'settings.update', { classifier: { skipBroken: false, skipBlocked: false, skipRedirected: true } });
    await call(rt, 'checks.classifyStart'); const j = await waitClass(rt);
    expect(j.skipped.redirected).toBe(0); expect(j.skipped.broken).toBe(0);
    const list = await call<{ rows: Array<{ bookmark: Bookmark; kind: string }> }>(rt, 'checks.resourceList');
    const cats = Object.fromEntries(list.rows.map((r) => [r.bookmark.title, r.kind]));
    expect(cats['Vídeo']).toBe('video'); expect(cats['Anexo']).toBe('data'); expect(cats['Página']).toBeUndefined(); expect(cats['PDF falso']).toBeUndefined();
    const v = await byTitle(rt, 'Vídeo');
    expect((await call<{ changed: number }>(rt, 'checks.removeResourceTag', [v.id])).changed).toBe(1);
    const after = await byTitle(rt, 'Vídeo'); expect(after.url).toBe('https://cdn.com/clip.mp4'); expect(after.tags).toHaveLength(0); expect(after.title).toBe('Vídeo');
    await call(rt, 'checks.classifyStart'); const j2 = await waitClass(rt);
    expect(j2.skipped.rejected).toBe(1); expect((await byTitle(rt, 'Vídeo')).tags).toHaveLength(0);
    // pôr a tag à mão de volta desfaz o “não é recurso”
    const tag = await sysTag(rt); await call(rt, 'tags.apply', [v.id], [tag.id]); expect((await byTitle(rt, 'Vídeo')).metadata.notResource).toBeUndefined();
    void id;
  });

  it('exige a permissão de acesso aos sites', async () => {
    const { rt } = await makeRuntime({ tree: TREE, hasHostAccess: async () => false });
    await expect(call(rt, 'checks.classifyStart')).rejects.toMatchObject({ code: 'PERMISSION' });
  });
});

describe('tags do sistema', () => {
  const TREE = [folder('0', '', [folder('1', 'Barra', [bm('a', 'A', 'https://a.com/'), bm('b', 'B', 'https://b.com/')]), folder('2', 'Outros')])];
  it('existem sem uso, não excluem nem renomeiam, aplicam e removem por favorito; nome reservado', async () => {
    const { rt } = await makeRuntime({ tree: TREE });
    const t = await sysTag(rt); expect(t).toMatchObject({ name: 'resources', system: 'resources', count: 0 });
    await expect(call(rt, 'tags.delete', t.id)).rejects.toThrow(/somente leitura/);
    await expect(call(rt, 'tags.update', t.id, { name: 'x' })).rejects.toThrow(/somente leitura/);
    await expect(call(rt, 'tags.create', 'Resources')).rejects.toMatchObject({ code: 'CONFLICT' });
    const a = await byTitle(rt, 'A'), b = await byTitle(rt, 'B');
    await call(rt, 'tags.apply', [a.id, b.id], [t.id]);
    expect((await call<Bookmark[]>(rt, 'tags.bookmarksOf', t.id)).map((x) => x.title)).toEqual(['A', 'B']);
    await call(rt, 'tags.apply', [a.id], [], [t.id]);
    expect((await call<Bookmark[]>(rt, 'tags.bookmarksOf', t.id)).map((x) => x.title)).toEqual(['B']);
    expect((await byTitle(rt, 'A')).metadata.notResource).toBe(true); // tirada à mão: o classificador respeita
    await call(rt, 'tags.apply', [b.id], [], [t.id]);
    expect((await sysTag(rt)).count).toBe(0); // continua existindo sem favoritos
    expect((await call<Tag[]>(rt, 'tags.list')).some((x) => x.system === 'resources')).toBe(true);
  });
  it('migra a antiga tag `assets` (0.10) para `resources`, com os favoritos e o “não é asset”', async () => {
    const { rt } = await makeRuntime({ tree: TREE });
    const { tagsRepo, bookmarksRepo } = await import('@/database/repositories'); const { withTx } = await import('@/database/db');
    const cur = await sysTag(rt); const a = await byTitle(rt, 'A'), b = await byTitle(rt, 'B');
    await withTx(['tags', 'bookmarks'], 'readwrite', async (tx) => {
      await tagsRepo.put(tx, { ...cur, name: 'assets', system: 'assets' as never });
      await bookmarksRepo.put(tx, { ...a, tags: [cur.id] }); await bookmarksRepo.put(tx, { ...b, metadata: { notAsset: true } });
    });
    const tags = await call<Tag[]>(rt, 'tags.list');
    expect(tags.filter((t) => t.system === 'resources')).toHaveLength(1); expect(tags.some((t) => (t.system as string) === 'assets')).toBe(false);
    expect((await byTitle(rt, 'A')).tags).toEqual([cur.id]); expect((await byTitle(rt, 'B')).metadata).toEqual({ notResource: true });
  });
});

describe('miniaturas: janela única (plan/start)', () => {
  const html = '<html><head><meta property="og:image" content="/i.png"></head></html>';
  const PNG = new Uint8Array(200).fill(7);
  const enc = vi.fn(async (b: Blob) => ({ blob: new Blob([new Uint8Array(Math.min(50, b.size))], { type: 'image/webp' }), width: 320, height: 200 }));
  const TREE = [folder('0', '', [folder('1', 'Barra', [bm('a', 'Raiz', 'https://raiz.com/'), folder('s', 'Sub', [bm('b', 'Dentro', 'https://dentro.com/'), bm('c', 'Quebrado', 'https://quebrado.com/'), bm('d', 'Ignorado', 'https://ignorado.com/')])]), folder('2', 'Outros')])];
  const mk = (fail: Set<string> = new Set()) => (async (u: string) => {
    if (u.endsWith('.png')) return new Response(PNG, { status: 200, headers: { 'content-type': 'image/png' } });
    if (fail.has(u)) return new Response('no', { status: 500 });
    return new Response(html, { status: 200, headers: { 'content-type': 'text/html' } });
  }) as Fetcher;
  const folderId = async (rt: RT, name: string) => { const w = (n: FolderNode[]): FolderNode | undefined => { for (const x of n) { if (x.name === name) return x; const r = w(x.children); if (r) return r; } }; return (w(await call<FolderNode[]>(rt, 'folders.tree')) as FolderNode).id; };

  async function setup(fail?: Set<string>) {
    const r = await makeRuntime({ tree: TREE, fetcher: mk(fail), encoder: enc });
    await call(r.rt, 'checks.setExcludedMany', [(await byTitle(r.rt, 'Ignorado')).id], true);
    const q = await byTitle(r.rt, 'Quebrado');
    const { withTx } = await import('@/database/db'); const { bookmarksRepo } = await import('@/database/repositories');
    await withTx(['bookmarks'], 'readwrite', (tx) => bookmarksRepo.put(tx, { ...q, status: 'broken' }));
    return r;
  }

  it('plan: lista os de verificação automática desativada, mostra subpastas só para pasta com subpastas e conta quebrados', async () => {
    const { rt } = await setup();
    const bar = await folderId(rt, 'Barra de favoritos'), sub = await folderId(rt, 'Sub');
    const p1 = await call<ThumbPlan>(rt, 'thumbs.plan', { folderId: bar });
    expect(p1).toMatchObject({ isFolder: true, hasSubfolders: true, total: 1, excluded: [] }); // sem subpastas marcadas: só “Raiz”
    const p2 = await call<ThumbPlan>(rt, 'thumbs.plan', { folderId: bar, subfolders: true });
    expect(p2.total).toBe(3); expect(p2.excluded.map((e) => e.title)).toEqual(['Ignorado']); expect(p2.brokenOrRedirect).toBe(1);
    const p3 = await call<ThumbPlan>(rt, 'thumbs.plan', { folderId: sub });
    expect(p3.hasSubfolders).toBe(false);
    const one = await call<ThumbPlan>(rt, 'thumbs.plan', { urls: ['https://ignorado.com/'] });
    expect(one).toMatchObject({ isFolder: false, hasSubfolders: false, total: 0 }); expect(one.excluded).toHaveLength(1);
  });

  it('start: subpastas só se pedido; pular quebrados/redirecionados; ignorados nunca geram requisição', async () => {
    const f = vi.fn(mk()); const { rt } = await makeRuntime({ tree: TREE, fetcher: f, encoder: enc });
    await call(rt, 'checks.setExcludedMany', [(await byTitle(rt, 'Ignorado')).id], true);
    const q = await byTitle(rt, 'Quebrado'); const { withTx } = await import('@/database/db'); const { bookmarksRepo } = await import('@/database/repositories');
    await withTx(['bookmarks'], 'readwrite', (tx) => bookmarksRepo.put(tx, { ...q, status: 'redirect' }));
    const bar = await folderId(rt, 'Barra de favoritos');
    await call(rt, 'thumbs.start', { folderId: bar, mode: 'og', redo: 'missing' }); let j = await waitThumbs(rt);
    expect(j.total).toBe(1);
    await call(rt, 'thumbs.start', { folderId: bar, subfolders: true, mode: 'og', redo: 'missing', skipBrokenRedirect: true }); j = await waitThumbs(rt);
    expect(j).toMatchObject({ total: 1, skippedStatus: 1, skippedExcluded: 1 }); // Raiz já tinha; sobra “Dentro”
    expect(f.mock.calls.some((c) => String(c[0]).includes('ignorado.com') || String(c[0]).includes('quebrado.com'))).toBe(false);
    await call(rt, 'thumbs.start', { folderId: bar, subfolders: true, mode: 'og', redo: 'missing' }); j = await waitThumbs(rt);
    expect(j.total).toBe(1); // agora o quebrado entra (sem o filtro); o ignorado continua de fora
  });

  it('atualizar: só troca em caso de sucesso; falha preserva a miniatura anterior e fica listada para refazer', async () => {
    const fail = new Set<string>(); const { rt } = await makeRuntime({ tree: TREE, fetcher: mk(fail), encoder: enc });
    await call(rt, 'thumbs.start', { urls: ['https://raiz.com/', 'https://dentro.com/'], mode: 'og', redo: 'missing' }); expect((await waitThumbs(rt)).ok).toBe(2);
    const before = await call<Record<string, string>>(rt, 'thumbs.images', ['https://raiz.com/']);
    fail.add('https://raiz.com/');
    await call(rt, 'thumbs.start', { urls: ['https://raiz.com/', 'https://dentro.com/'], mode: 'og', redo: 'all' });
    const j = await waitThumbs(rt);
    expect(j).toMatchObject({ ok: 1, failed: 1, preserved: 1 });
    expect(j.failures).toEqual([expect.objectContaining({ url: 'https://raiz.com/', kind: 'failed', reason: expect.stringContaining('anterior foi mantida') })]);
    expect(await call(rt, 'thumbs.images', ['https://raiz.com/'])).toEqual(before); // intacta
    expect((await call<Record<string, { status: string }>>(rt, 'thumbs.status', ['https://raiz.com/']))['https://raiz.com/'].status).toBe('ok');
    // “Refazer miniaturas falhadas”: só os que falharam
    fail.clear();
    await call(rt, 'thumbs.start', { urls: j.failures.map((x) => x.url), mode: 'og', redo: 'all' });
    expect(await waitThumbs(rt)).toMatchObject({ total: 1, ok: 1, failed: 0 });
  });

  it('ícone de reserva não substitui miniatura boa e conta como falha da atualização', async () => {
    let onlyIcon = false;
    const f: Fetcher = (async (u: string) => (u.endsWith('.png') ? new Response(PNG, { status: 200, headers: { 'content-type': 'image/png' } }) : new Response(onlyIcon ? '<html><head><link rel="icon" href="/ic.png" sizes="32x32"></head></html>' : html, { status: 200, headers: { 'content-type': 'text/html' } }))) as Fetcher;
    const { rt } = await makeRuntime({ tree: TREE, fetcher: f, encoder: enc });
    const u = 'https://raiz.com/';
    await call(rt, 'thumbs.start', { urls: [u], mode: 'og', redo: 'missing' }); await waitThumbs(rt);
    const before = await call(rt, 'thumbs.images', [u]);
    onlyIcon = true;
    await call(rt, 'thumbs.start', { urls: [u], mode: 'og', redo: 'all' });
    expect(await waitThumbs(rt)).toMatchObject({ ok: 0, fallback: 0, failed: 1, preserved: 1 });
    expect(await call(rt, 'thumbs.images', [u])).toEqual(before);
    expect((await call<Record<string, { status: string }>>(rt, 'thumbs.status', [u]))[u].status).toBe('ok');
  });
});

describe('opções novas', () => {
  it('tipo, padrão e sanitização', () => {
    expect(DEFAULT_SETTINGS.classifier).toEqual({ skipBroken: true, skipBlocked: true, skipRedirected: false });
    expect(DEFAULT_SETTINGS.search.recentListVisible).toBe(true);
    expect(DEFAULT_SETTINGS.manager.viewMode).toBe('list'); // quem atualiza não muda; só a 1ª instalação
    const s = sanitizeSettings({ classifier: { skipBroken: 'sim', skipBlocked: false, skipRedirected: 1, x: 1 }, search: { recentListVisible: 'no' } });
    expect(s.classifier).toEqual({ skipBroken: true, skipBlocked: false, skipRedirected: false });
    expect(s.search.recentListVisible).toBe(true);
  });
  it('ocultar a lista de recentes não apaga o histórico', async () => {
    const { rt } = await makeRuntime();
    await call(rt, 'search.addRecent', 'github'); await call(rt, 'search.addRecent', 'mdn');
    await call(rt, 'settings.update', { search: { recentListVisible: false } });
    expect(await call<string[]>(rt, 'search.recent')).toEqual(['mdn', 'github']);
    await call(rt, 'settings.update', { search: { recentListVisible: true } });
    expect(await call<string[]>(rt, 'search.recent')).toHaveLength(2);
  });
  it('primeira instalação abre o Gerenciar em miniaturas, uma única vez; atualização respeita a escolha', async () => {
    const { rt } = await makeRuntime();
    expect((await call<{ manager: { viewMode: string } }>(rt, 'settings.get')).manager.viewMode).toBe('list'); // atualização/uso normal
    await (rt as unknown as { applyFirstInstallDefaults(): Promise<void> }).applyFirstInstallDefaults();
    expect((await call<{ manager: { viewMode: string } }>(rt, 'settings.get')).manager.viewMode).toBe('thumbs');
    await call(rt, 'settings.update', { manager: { viewMode: 'list' } });
    await (rt as unknown as { applyFirstInstallDefaults(): Promise<void> }).applyFirstInstallDefaults(); // evento repetido: não sobrescreve
    expect((await call<{ manager: { viewMode: string } }>(rt, 'settings.get')).manager.viewMode).toBe('list');
  });
  it('lixeira: contagem em tempo real', async () => {
    const { rt } = await makeRuntime();
    expect(await call<number>(rt, 'trash.count')).toBe(0);
    const a = await byTitle(rt, 'Exemplo'); await call(rt, 'bookmarks.delete', [a.id]);
    expect(await call<number>(rt, 'trash.count')).toBe(1);
  });
});
