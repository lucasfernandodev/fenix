import { AppError } from '@/core/errors';
import type { Bookmark, ThumbBlob, ThumbRef, ThumbSource } from '@/core/types';
import { DEFAULT_NORMALIZE, isPrivateHost, normalizeUrl } from '@/core/utils/url';
import { withTx } from '@/database/db';
import { bookmarksRepo, foldersRepo, tagsRepo, thumbBlobsRepo, thumbRefsRepo } from '@/database/repositories';
import type { Capturer, CaptureWait } from '@/integrations/image/capture';
import type { Encoder } from '@/integrations/image/encode';
import { isExcluded } from '@/modules/automation/exclusion';
import { isBotChallenge, type Fetcher } from '@/modules/checks/links';
import type { Ctx } from '../shared-context';
import { imageCandidates, youtubeThumb, type Candidate } from './extract';

export interface ThumbsDeps { ctx: Ctx; fetcher: Fetcher; encoder: Encoder; capturer: Capturer; hasHostAccess: () => Promise<boolean> }
export type ThumbMode = 'auto' | 'og' | 'capture';
export type Redo = 'missing' | 'failed' | 'all';
export interface ThumbFailure { url: string; reason: string; kind: 'failed' | 'fallback' }
export interface ThumbJob {
  running: boolean; total: number; done: number; ok: number; fallback: number; failed: number; skipped: number;
  /** Dos `failed`: quantos já tinham miniatura e a anterior foi mantida. */
  preserved: number;
  /** Dos `skipped`: ignorados por status quebrado/redirecionado e por “verificação automática desativada”. */
  skippedStatus: number; skippedExcluded: number; skippedDuplicates: number;
  startedAt: number; finishedAt?: number; cancelled?: boolean; failures: ThumbFailure[];
}
export interface ThumbTarget { urls?: string[]; folderId?: string; subfolders?: boolean }
export interface ThumbStartOptions extends ThumbTarget { mode: ThumbMode; redo: Redo; /** Só na captura de tela; omitido = vale o das Configurações. */ captureWait?: CaptureWait; captureDelayMs?: number; skipBrokenRedirect?: boolean; /** Padrão ligado: favoritos com o mesmo endereço (normalizado) são processados uma vez e compartilham a miniatura. */ skipDuplicates?: boolean }
export interface ThumbPlan {
  /** Endereços que entrariam na fila (sem contar o filtro de status). */
  total: number; withThumb: number;
  /** Favoritos com “verificação automática” desativada (do favorito, da pasta ou recurso): não terão miniatura. */
  excluded: Array<{ id: string; title: string; url: string }>;
  /** Favoritos com status quebrado/redirecionado (ficam de fora se o usuário pedir). */
  brokenOrRedirect: number;
  /** Favoritos repetidos (mesmo endereço normalizado): dividem uma miniatura só. */
  duplicates: number;
  /** Ignorados por causa das Configurações › Miniaturas (rede local sem permissão, domínio na lista de exclusão). */
  blocked: Array<{ url: string; title: string; reason: 'private' | 'domain' }>;
  /** A pasta escolhida tem subpastas (a opção “também em subpastas” só aparece nesse caso). */
  hasSubfolders: boolean; isFolder: boolean;
}
export interface LastResponse { url: string; status: number; headers: Record<string, string>; body: string; at: number }
export type ManualSpec = { kind: 'none' } | { kind: 'link'; url: string } | { kind: 'data'; dataUrl: string };

const WIDTH = { small: 160, medium: 320, large: 480 } as const;
const QUALITY = { low: 0.5, normal: 0.75, high: 0.9 } as const;
const TIMEOUT = 12000; const MAX_HTML = 600_000; const MAX_IMG = 8_000_000;
const PROFILES: Array<{ name: string; headers?: Record<string, string> }> = [{ name: 'A (cabeçalhos de navegador)', headers: { Accept: 'text/html,application/xhtml+xml;q=0.9,*/*;q=0.8', 'Accept-Language': 'pt-BR,pt;q=0.9,en;q=0.8' } }, { name: 'B (simples)' }];
const idle = (): ThumbJob => ({ running: false, total: 0, done: 0, ok: 0, fallback: 0, failed: 0, skipped: 0, preserved: 0, skippedStatus: 0, skippedExcluded: 0, skippedDuplicates: 0, startedAt: 0, failures: [] });
export const thumbKey = (url: string): string => normalizeUrl(url, DEFAULT_NORMALIZE);
const hostOfKey = (key: string): string => key.split(/[/?#]/)[0].replace(/:\d+$/, '').toLowerCase();
/** Por que o endereço não entra no download, segundo as Configurações (a mesma regra vale na prévia e no download). */
export function settingsBlock(url: string, t: { allowPrivateHosts: boolean; excludedDomains: string[] }): 'private' | 'domain' | null {
  if (!t.allowPrivateHosts && isPrivateHost(url)) return 'private';
  const host = hostOfKey(thumbKey(url));
  return t.excludedDomains.some((d) => host === d || host.endsWith('.' + d)) ? 'domain' : null;
}

const b64 = (buf: ArrayBuffer): string => { const u = new Uint8Array(buf); let s = ''; for (let i = 0; i < u.length; i += 0x8000) s += String.fromCharCode(...u.subarray(i, i + 0x8000)); return btoa(s); };
const unb64 = (s: string): Uint8Array => { const bin = atob(s); const u = new Uint8Array(bin.length); for (let i = 0; i < bin.length; i++) u[i] = bin.charCodeAt(i); return u; };
const errText = (e: unknown): string => (e instanceof Error ? e.message : String(e));

class Fail extends Error { constructor(m: string, readonly gone = false) { super(m); } }

export class ThumbService {
  private job: ThumbJob = idle();
  private ctl: AbortController | null = null;
  private last = new Map<string, LastResponse>();
  private capLock: Promise<unknown> = Promise.resolve();
  private cap: { wait: CaptureWait; delayMs: number } | null = null;
  constructor(private d: ThumbsDeps) {}
  private get c(): Ctx { return this.d.ctx; }

  // ───── leitura ─────
  async images(urls: string[]): Promise<Record<string, string>> {
    const out: Record<string, string> = {}; const seen = new Map<string, string[]>();
    for (const u of new Set(urls)) { const k = thumbKey(u); const l = seen.get(k) ?? []; l.push(u); seen.set(k, l); }
    await withTx(['thumbRefs', 'thumbBlobs'], 'readonly', async (tx) => {
      for (const [k, us] of seen) {
        const ref = await thumbRefsRepo.get(k, tx); if (!ref || ref.status === 'failed') continue;
        const row = await thumbBlobsRepo.get(k, tx); if (!row) continue;
        const url = `data:${row.mime};base64,${b64(row.data)}`; us.forEach((u) => { out[u] = url; });
      }
    });
    return out;
  }
  /**
   * Prévia das pastas (modo miniatura): até `limit` favoritos DIRETOS de cada pasta, os que têm miniatura primeiro.
   * Pasta sem favoritos diretos não aparece no resultado (a tela usa o ícone da pasta).
   */
  async folderPreviews(folderIds: string[], limit = 4): Promise<Record<string, Array<{ url: string; thumb?: string }>>> {
    const out: Record<string, Array<{ url: string; thumb?: string }>> = {};
    const direct = async (fid: string, n: number): Promise<Array<{ url: string; thumb?: string }>> => {
      const bms = (await bookmarksRepo.byIndex('folderId', fid)).filter((b) => !!b.url); if (!bms.length) return [];
      const imgs = await this.images(bms.slice(0, 200).map((b) => b.url));
      const withThumb = bms.filter((b) => imgs[b.url]); const without = bms.filter((b) => !imgs[b.url]);
      return [...withThumb, ...without].slice(0, n).map((b) => (imgs[b.url] ? { url: b.url, thumb: imgs[b.url] } : { url: b.url }));
    };
    const folders = await foldersRepo.all();
    for (const fid of new Set(folderIds)) {
      const mine = await direct(fid, limit);
      if (mine.length) { out[fid] = mine; continue; }
      // só tem subpastas (1 nível): cada subpasta entra com a sua melhor miniatura; as que não têm favoritos diretos ficam de fora
      const subs = folders.filter((f) => f.parentId === fid).sort((a, b) => a.position - b.position);
      const tiles: Array<{ url: string; thumb?: string }> = [];
      for (const f of subs) { if (tiles.length >= limit) break; const one = await direct(f.id, 1); if (one.length) tiles.push(one[0]); }
      if (tiles.length) out[fid] = tiles;
    }
    return out;
  }
  async status(urls: string[]): Promise<Record<string, Pick<ThumbRef, 'status' | 'source' | 'reason' | 'bytes' | 'attempts' | 'createdAt'>>> {
    const out: Record<string, Pick<ThumbRef, 'status' | 'source' | 'reason' | 'bytes' | 'attempts' | 'createdAt'>> = {};
    for (const u of new Set(urls)) { const r = await thumbRefsRepo.get(thumbKey(u)); if (r) out[u] = { status: r.status, source: r.source, reason: r.reason, bytes: r.bytes, attempts: r.attempts, createdAt: r.createdAt }; }
    return out;
  }
  async usage(): Promise<{ count: number; bytes: number; ok: number; fallback: number; failed: number }> {
    const rows = await thumbRefsRepo.all(); const u = { count: rows.length, bytes: 0, ok: 0, fallback: 0, failed: 0 };
    for (const r of rows) { u.bytes += r.bytes; u[r.status]++; }
    return u;
  }
  lastResponse(url: string): LastResponse | null { return this.last.get(thumbKey(url)) ?? null; }
  jobStatus(): ThumbJob { return { ...this.job, failures: [...this.job.failures] }; }
  cancel(): void { this.ctl?.abort(); }

  // ───── escrita ─────
  private async put(ref: ThumbRef, data?: { buf: ArrayBuffer; mime: string }): Promise<void> {
    await withTx(['thumbRefs', 'thumbBlobs'], 'readwrite', async (tx) => {
      await thumbRefsRepo.put(tx, ref);
      if (data) await thumbBlobsRepo.put(tx, { key: ref.key, data: data.buf, mime: data.mime } as ThumbBlob); else await thumbBlobsRepo.delete(tx, ref.key);
    });
    this.c.bus.emit('thumb');
  }
  private async dropKeys(keys: string[]): Promise<number> {
    let n = 0;
    await withTx(['thumbRefs', 'thumbBlobs'], 'readwrite', async (tx) => { for (const k of new Set(keys)) { if (await thumbRefsRepo.get(k, tx)) n++; await thumbRefsRepo.delete(tx, k); await thumbBlobsRepo.delete(tx, k); } });
    if (n) this.c.bus.emit('thumb');
    return n;
  }
  /** Limite global: descarta as mais antigas até caber em 90% do limite. */
  async prune(): Promise<number> {
    const max = (await this.c.settings()).thumbnails.maxMB * 1024 * 1024;
    const rows = await thumbRefsRepo.all(); let total = rows.reduce((s, r) => s + r.bytes, 0);
    if (total <= max) return 0;
    const drop: string[] = [];
    for (const r of [...rows].sort((a, b) => a.createdAt - b.createdAt)) { if (total <= max * 0.9) break; drop.push(r.key); total -= r.bytes; }
    return this.dropKeys(drop);
  }

  async remove(scope: { kind: 'urls'; urls: string[] } | { kind: 'folder'; folderId: string; subfolders?: boolean } | { kind: 'domain'; domain: string } | { kind: 'failed' } | { kind: 'all' }): Promise<{ removed: number }> {
    let keys: string[] = [];
    if (scope.kind === 'urls') keys = scope.urls.map(thumbKey);
    else if (scope.kind === 'all') keys = (await thumbRefsRepo.all()).map((r) => r.key);
    else if (scope.kind === 'failed') keys = (await thumbRefsRepo.all()).filter((r) => r.status !== 'ok').map((r) => r.key);
    else if (scope.kind === 'domain') { const d = scope.domain.trim().toLowerCase().replace(/^www\./, ''); if (!d) throw new AppError('INVALID', 'Informe um domínio.'); keys = (await thumbRefsRepo.all()).map((r) => r.key).filter((k) => { const h = hostOfKey(k).replace(/^www\./, ''); return h === d || h.endsWith('.' + d); }); }
    else keys = (await this.inFolder(scope.folderId, scope.subfolders === true)).map((b) => thumbKey(b.url));
    const removed = await this.dropKeys(keys); void this.last;
    return { removed };
  }
  private async inFolder(folderId: string, sub: boolean): Promise<Bookmark[]> {
    const fs = await foldersRepo.all(); if (!fs.some((f) => f.id === folderId)) throw new AppError('NOT_FOUND', 'Pasta não encontrada.');
    const s = new Set([folderId]); if (sub) for (let g = true; g;) { g = false; for (const f of fs) if (f.parentId && s.has(f.parentId) && !s.has(f.id)) { s.add(f.id); g = true; } }
    return (await bookmarksRepo.all()).filter((b) => s.has(b.folderId));
  }

  // ───── rede ─────
  private async get(url: string, mode: 'cors' = 'cors', headers?: Record<string, string>): Promise<Response> {
    const ctl = new AbortController(); const t = setTimeout(() => ctl.abort(), TIMEOUT); const ext = this.ctl?.signal; const ab = () => ctl.abort(); ext?.addEventListener('abort', ab);
    try { return await this.d.fetcher(url, { method: 'GET', mode, signal: ctl.signal, headers }); } finally { clearTimeout(t); ext?.removeEventListener('abort', ab); }
  }
  private async readText(res: Response, max: number): Promise<string> {
    if (!res.body) return (await res.text()).slice(0, max);
    const rd = res.body.getReader(); const dec = new TextDecoder(); let s = '';
    for (;;) { const { done, value } = await rd.read(); if (done) break; s += dec.decode(value, { stream: true }); if (s.length >= max) { await rd.cancel().catch(() => undefined); break; } }
    return s;
  }
  /** Vários perfis de requisição; desafio anti-robô → próximo perfil. Guarda a última resposta (só em memória). */
  private async fetchHtml(url: string, attempts: string[]): Promise<string> {
    let gone = 0;
    for (const p of PROFILES) {
      try {
        const res = await this.get(url, 'cors', p.headers); const body = await this.readText(res, MAX_HTML);
        this.last.set(thumbKey(url), { url, status: res.status, headers: Object.fromEntries(res.headers.entries()), body: body.slice(0, 20000), at: this.c.now() });
        if (isBotChallenge(res) && res.status >= 400) { attempts.push(`página: perfil ${p.name} → ${res.status} (desafio anti-robô)`); continue; }
        if (!res.ok) { if (res.status === 404 || res.status === 410) gone++; attempts.push(`página: perfil ${p.name} → HTTP ${res.status}`); continue; }
        attempts.push(`página: perfil ${p.name} → ${res.status}`); return body;
      } catch (e) { attempts.push(`página: perfil ${p.name} → ${errText(e)}`); }
    }
    throw new Fail('Não foi possível ler a página (ver tentativas).', gone === PROFILES.length); // 404/410 em todos os perfis: a página não existe, fotografar não ajuda
  }
  private async fetchImage(url: string): Promise<Blob> {
    const res = await this.get(url);
    if (!res.ok) throw new Fail(`HTTP ${res.status}`);
    const ct = (res.headers.get('content-type') ?? '').split(';')[0].trim().toLowerCase();
    if (ct && !ct.startsWith('image/') && ct !== 'application/octet-stream') throw new Fail(`não é imagem (${ct})`);
    const blob = await res.blob(); if (blob.size > MAX_IMG) throw new Fail('imagem grande demais'); if (blob.size < 100) throw new Fail('imagem vazia');
    return ct.startsWith('image/') ? blob : new Blob([blob], { type: 'image/png' });
  }
  private async encode(blob: Blob) {
    const st = (await this.c.settings()).thumbnails; const w = WIDTH[st.size];
    const r = await this.d.encoder(blob, { width: w, height: Math.round(w * 0.625), quality: QUALITY[st.quality] });
    return { ...r, buf: await r.blob.arrayBuffer() };
  }

  private async viaOg(url: string, attempts: string[]): Promise<{ ref: Omit<ThumbRef, 'key' | 'createdAt' | 'attempts'>; buf: ArrayBuffer; mime: string }> {
    const yt = youtubeThumb(url); let cands: Candidate[];
    if (yt) cands = [{ url: yt, kind: 'og', fallback: false }];
    else { const html = await this.fetchHtml(url, attempts); cands = imageCandidates(html, url); }
    const good = cands.filter((c) => !c.fallback).slice(0, 5), reserve = cands.filter((c) => c.fallback).slice(0, 3);
    for (const c of [...good, ...reserve]) {
      try {
        const out = await this.encode(await this.fetchImage(c.url)); attempts.push(`imagem ${c.url} → ok`);
        const base = { source: (yt ? 'youtube' : 'og') as ThumbSource, sourceUrl: c.url, bytes: out.buf.byteLength, width: out.width, height: out.height };
        return c.fallback ? { ref: { ...base, status: 'fallback', reason: 'Só foi encontrado o ícone do site (sem imagem de destaque).' }, buf: out.buf, mime: 'image/webp' } : { ref: { ...base, status: 'ok' }, buf: out.buf, mime: 'image/webp' };
      } catch (e) { attempts.push(`imagem ${c.url} → ${errText(e)}`); }
    }
    throw new Fail(cands.length ? 'Nenhuma imagem utilizável.' : 'A página não informa imagem.');
  }
  private viaCapture(url: string, attempts: string[]): Promise<{ ref: Omit<ThumbRef, 'key' | 'createdAt' | 'attempts'>; buf: ArrayBuffer; mime: string }> {
    const run = async () => {
      const st = (await this.c.settings()).thumbnails; const cap = this.cap ?? { wait: st.captureWait, delayMs: st.captureDelayMs };
      try { const out = await this.encode(await this.d.capturer(url, cap.delayMs, this.ctl?.signal ?? new AbortController().signal, cap.wait)); attempts.push('captura → ok'); return { ref: { status: 'ok' as const, source: 'capture' as const, bytes: out.buf.byteLength, width: out.width, height: out.height }, buf: out.buf, mime: 'image/webp' }; }
      catch (e) { attempts.push(`captura → ${errText(e)}`); throw new Fail(errText(e)); }
    };
    const p = this.capLock.then(run, run); this.capLock = p.catch(() => undefined); return p; // captura sempre 1 por vez
  }

  /**
   * Processa uma URL e grava o resultado. A miniatura que já existe SÓ é trocada por uma nova boa:
   * falha, ícone de reserva ou erro de gravação deixam a anterior exatamente como estava.
   */
  private async processOne(url: string, mode: ThumbMode): Promise<{ ref: ThumbRef; outcome: 'ok' | 'fallback' | 'failed'; reason?: string; preserved?: boolean }> {
    const key = thumbKey(url); const attempts: string[] = []; const existing = await thumbRefsRepo.get(key);
    const hadGood = existing?.status === 'ok';
    let res: Awaited<ReturnType<ThumbService['viaOg']>> | null = null; let reason = ''; let pageGone = false;
    const tryM = async (m: 'og' | 'capture') => { try { res = await (m === 'og' ? this.viaOg(url, attempts) : this.viaCapture(url, attempts)); return res.ref.status === 'ok'; } catch (e) { reason = errText(e); if (e instanceof Fail && e.gone) pageGone = true; return false; } };
    if (mode === 'capture') await tryM('capture');
    else { const ok = await tryM('og'); if (!ok && mode === 'auto' && !pageGone) { const prev = res; if (await tryM('capture')) { /* captura salvou */ } else if (prev) res = prev; } }
    const now = this.c.now();
    if (res) {
      const r = res as Awaited<ReturnType<typeof this.viaOg>>;
      if (r.ref.status !== 'ok' && hadGood) return { ref: existing as ThumbRef, outcome: 'failed', reason: `${r.ref.reason ?? 'Só o ícone do site foi encontrado'} A miniatura anterior foi mantida.`, preserved: true };
      const ref: ThumbRef = { key, ...r.ref, createdAt: now, attempts };
      try { await this.put(ref, { buf: r.buf, mime: r.mime }); } catch (e) { if (hadGood) return { ref: existing as ThumbRef, outcome: 'failed', reason: `Não foi possível gravar a nova miniatura (${errText(e)}). A anterior foi mantida.`, preserved: true }; throw e; }
      return r.ref.status === 'ok' ? { ref, outcome: 'ok' } : { ref, outcome: 'fallback', reason: r.ref.reason };
    }
    if (hadGood) return { ref: existing as ThumbRef, outcome: 'failed', reason: `${reason || 'Falhou.'} A miniatura anterior foi mantida.`, preserved: true };
    const ref: ThumbRef = { key, status: 'failed', reason: reason || 'Falhou.', bytes: 0, createdAt: now, attempts }; await this.put(ref);
    return { ref, outcome: 'failed', reason: ref.reason };
  }

  async setManual(url: string, spec: ManualSpec): Promise<ThumbRef | null> {
    const key = thumbKey(url);
    if (spec.kind === 'none') { await this.dropKeys([key]); return null; }
    try {
      const blob = spec.kind === 'link' ? await this.fetchImage(spec.url) : (() => { const m = /^data:(image\/[\w.+-]+);base64,(.+)$/.exec(spec.dataUrl); if (!m) throw new Fail('Imagem inválida.'); return new Blob([unb64(m[2]).buffer as ArrayBuffer], { type: m[1] }); })();
      const out = await this.encode(blob);
      const ref: ThumbRef = { key, status: 'ok', source: 'manual', sourceUrl: spec.kind === 'link' ? spec.url : undefined, bytes: out.buf.byteLength, width: out.width, height: out.height, createdAt: this.c.now(), attempts: ['manual'] };
      await this.put(ref, { buf: out.buf, mime: 'image/webp' }); await this.prune(); return ref;
    } catch (e) { throw new AppError('INVALID', `Não foi possível usar a imagem: ${errText(e)}`); }
  }

  // ───── lote ─────
  /** Quem entra na fila: favoritos da pasta (com ou sem subpastas), ou os endereços dados (ligados aos favoritos de mesma URL, quando existem). */
  private async resolve(t: ThumbTarget): Promise<{ items: Array<{ url: string; bookmark?: Bookmark }>; hasSubfolders: boolean; isFolder: boolean }> {
    if (t.folderId) {
      const fs = await foldersRepo.all();
      const hasSubfolders = fs.some((f) => f.parentId === t.folderId);
      return { items: (await this.inFolder(t.folderId, t.subfolders === true)).map((b) => ({ url: b.url, bookmark: b })), hasSubfolders, isFolder: true };
    }
    const items: Array<{ url: string; bookmark?: Bookmark }> = [];
    for (const u of [...new Set((t.urls ?? []).map(String))]) { const bs = /^https?:/i.test(u) ? await bookmarksRepo.byIndex('url', u) : []; items.push({ url: u, bookmark: bs[0] }); }
    return { items, hasSubfolders: false, isFolder: false };
  }

  /** Prévia para a janela “Baixar miniaturas”: o que entra, o que será ignorado e se há subpastas. */
  async plan(t: ThumbTarget): Promise<ThumbPlan> {
    const st = await this.c.settings();
    const [r, folders, tags, refs] = await Promise.all([this.resolve(t), foldersRepo.all(), tagsRepo.all(), thumbRefsRepo.all()]);
    const fm = new Map(folders.map((f) => [f.id, f])), tm = new Map(tags.map((x) => [x.id, x])), have = new Set(refs.filter((x) => x.status === 'ok').map((x) => x.key));
    const excluded: ThumbPlan['excluded'] = []; const blocked: ThumbPlan['blocked'] = []; let total = 0, withThumb = 0, bad = 0, dups = 0; const seen = new Set<string>();
    for (const it of r.items) {
      if (it.bookmark && isExcluded(it.bookmark, fm, tm, st.automation.skipAssets)) { excluded.push({ id: it.bookmark.id, title: it.bookmark.title, url: it.bookmark.url }); continue; }
      const k = thumbKey(it.url); if (!/^https?:/i.test(it.url)) continue;
      const why = settingsBlock(it.url, st.thumbnails); if (why) { blocked.push({ url: it.url, title: it.bookmark?.title ?? '', reason: why }); continue; }
      if (seen.has(k)) { dups++; continue; } seen.add(k); total++;
      if (have.has(k)) withThumb++;
      if (it.bookmark?.status === 'broken' || it.bookmark?.status === 'redirect') bad++;
    }
    return { total, withThumb, excluded, blocked, brokenOrRedirect: bad, duplicates: dups, hasSubfolders: r.hasSubfolders, isFolder: r.isFolder };
  }

  async start(o: ThumbStartOptions): Promise<ThumbJob> {
    if (this.job.running) throw new AppError('CONFLICT', 'Já há um download de miniaturas em andamento.');
    if (!['auto', 'og', 'capture'].includes(o.mode) || !['missing', 'failed', 'all'].includes(o.redo)) throw new AppError('INVALID', 'Opções inválidas.');
    if (!(await this.d.hasHostAccess())) throw new AppError('PERMISSION', 'Falta a permissão de acesso aos sites. Clique de novo e permita.');
    const skipStatus = o.skipBrokenRedirect === true; const sub = o.subfolders === true;
    const st = await this.c.settings(); const t = st.thumbnails;
    const [r, folders, tags] = await Promise.all([this.resolve({ urls: o.urls, folderId: o.folderId, subfolders: sub }), foldersRepo.all(), tagsRepo.all()]);
    const fm = new Map(folders.map((f) => [f.id, f])), tm = new Map(tags.map((x) => [x.id, x]));
    const dedupe = o.skipDuplicates !== false; let skipped = 0, skippedStatus = 0, skippedExcluded = 0, skippedDuplicates = 0;
    const seen = new Set<string>(); const list: string[] = []; const refs = new Map((await thumbRefsRepo.all()).map((x) => [x.key, x]));
    for (const it of r.items) {
      const u = it.url; const k = thumbKey(u); if (!/^https?:/i.test(u)) continue;
      if (seen.has(k)) { if (dedupe) { skipped++; skippedDuplicates++; continue; } } else seen.add(k);
      if (it.bookmark && isExcluded(it.bookmark, fm, tm, st.automation.skipAssets)) { skipped++; skippedExcluded++; continue; }
      if (settingsBlock(u, t)) { skipped++; continue; }
      if (skipStatus && (it.bookmark?.status === 'broken' || it.bookmark?.status === 'redirect')) { skipped++; skippedStatus++; continue; }
      const ref = refs.get(k);
      if (o.redo === 'missing' && ref) continue;
      if (o.redo === 'failed' && ref?.status === 'ok') continue;
      if (o.mode !== 'capture' && ref?.status === 'ok' && ref.source === 'capture') continue; // captura feita não é trocada por og
      list.push(u);
    }
    const clampMs = (v: unknown, def: number): number => (typeof v === 'number' && Number.isFinite(v) ? Math.min(8000, Math.max(500, Math.round(v))) : def);
    this.cap = { wait: o.captureWait === 'timeout' || o.captureWait === 'load' ? o.captureWait : t.captureWait, delayMs: clampMs(o.captureDelayMs, t.captureDelayMs) };
    this.ctl = new AbortController(); const signal = this.ctl.signal;
    this.job = { ...idle(), running: true, total: list.length, skipped, skippedStatus, skippedExcluded, skippedDuplicates, startedAt: this.c.now() };
    let i = 0; const conc = o.mode === 'capture' ? 1 : t.concurrency;
    const worker = async () => {
      while (!signal.aborted) {
        const u = list[i++]; if (u === undefined) return;
        try {
          const r1 = await this.processOne(u, o.mode);
          if (r1.outcome === 'ok') this.job.ok++;
          else if (r1.outcome === 'fallback') { this.job.fallback++; this.job.failures.push({ url: u, reason: r1.reason ?? 'só ícone', kind: 'fallback' }); }
          else { this.job.failed++; if (r1.preserved) this.job.preserved++; this.job.failures.push({ url: u, reason: r1.reason ?? 'falhou', kind: 'failed' }); }
        } catch (e) { this.job.failed++; this.job.failures.push({ url: u, reason: errText(e), kind: 'failed' }); }
        this.job.done++;
      }
    };
    void Promise.all(Array.from({ length: Math.max(1, Math.min(conc, list.length)) }, worker)).finally(async () => { this.job.cancelled = signal.aborted || undefined; this.job.running = false; this.job.finishedAt = this.c.now(); await this.prune().catch(() => undefined); this.c.bus.emit('thumb'); });
    return this.jobStatus();
  }
}
