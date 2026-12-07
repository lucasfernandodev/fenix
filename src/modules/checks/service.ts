import { AppError } from '@/core/errors';
import { newId } from '@/core/ids';
import type { Bookmark, Folder, LinkStatus, Tag } from '@/core/types';
import { withTx } from '@/database/db';
import { bookmarksRepo, foldersRepo, metaRepo, tagsRepo } from '@/database/repositories';
import type { NormalizeOptions } from '@/core/utils/url';
import type { Ctx } from '../shared-context';
import { isExcluded } from '../automation/exclusion';
import { isPrivateHost } from '@/core/utils/url';
import { detectResource, isResourceKind, resourceKindByUrl, type ResourceHeaders, type ResourceHit, type ResourceKind, type ResourceSource } from './resources';
import { compareSets, findDuplicates, mergeMetadata, newestFirst, sortGroups, type CompareMode, type Comparison, type Criterion, type DupGroup, type GroupSort } from './duplicates';
import { linkStatusOf, runChecks, selectCheckable, type Fetcher, type LinkResult } from './links';

export interface ChecksDeps { ctx: Ctx; ensureSystemTags: () => Promise<Tag[]>; hasHostAccess: () => Promise<boolean>; fetcher: Fetcher; removeBookmarks: (ids: string[]) => Promise<{ trashed: number; entryIds: string[] }>; updateBookmark: (id: string, patch: { url?: string; tags?: string[]; description?: string; notes?: string }) => Promise<Bookmark> }
export interface JobStatus { running: boolean; total: number; done: number; skippedExcluded: number; skippedPrivate: number; startedAt: number; finishedAt?: number; cancelled?: boolean }
export interface ClassifyOptions { skipBroken: boolean; skipBlocked: boolean; skipRedirected: boolean }
export interface ClassifyJob {
  running: boolean; total: number; done: number; found: number; already: number; noResponse: number; errors: number;
  skipped: { excluded: number; broken: number; blocked: number; redirected: number; private: number; rejected: number };
  byKind: Partial<Record<ResourceKind, number>>; startedAt: number; finishedAt?: number; cancelled?: boolean;
}
const cIdle = (): ClassifyJob => ({ running: false, total: 0, done: 0, found: 0, already: 0, noResponse: 0, errors: 0, skipped: { excluded: 0, broken: 0, blocked: 0, redirected: 0, private: 0, rejected: 0 }, byKind: {}, startedAt: 0 });

const RESULTS_KEY = 'linkResults';
const CONCURRENCY = 4;
const TIMEOUT_MS = 12000;
const idle = (): JobStatus => ({ running: false, total: 0, done: 0, skippedExcluded: 0, skippedPrivate: 0, startedAt: 0 });

/** Verificações: duplicatas, comparar pastas, links quebrados e classificador de assets. */
export class ChecksService {
  private job: JobStatus = idle();
  private ctl: AbortController | null = null;
  constructor(private d: ChecksDeps) {}
  private get c(): Ctx { return this.d.ctx; }

  private async norm(): Promise<NormalizeOptions> { return (await this.c.settings()).duplicates; }
  private async paths(): Promise<Record<string, string>> {
    const fs = await foldersRepo.all(); const by = new Map(fs.map((f) => [f.id, f])); const out: Record<string, string> = {};
    for (const f of fs) { const p: string[] = []; const seen = new Set<string>(); for (let x: Folder | undefined = f; x && !seen.has(x.id); x = x.parentId ? by.get(x.parentId) : undefined) { seen.add(x.id); p.unshift(x.name); } out[f.id] = p.join(' / '); }
    return out;
  }

  // ───── Duplicatas ─────
  async duplicates(criterion: Criterion, sort: GroupSort = 'most', threshold = 80): Promise<{ groups: DupGroup[]; paths: Record<string, string> }> {
    if (!['identical', 'normalized', 'domain', 'similar'].includes(criterion)) throw new AppError('INVALID', 'Critério inválido.');
    const groups = sortGroups(findDuplicates(await bookmarksRepo.all(), criterion, await this.norm(), threshold), sort).map((g) => ({ ...g, bookmarks: newestFirst(g.bookmarks) }));
    return { groups, paths: await this.paths() };
  }

  /** Mantém um, junta (opcionalmente) os metadados e manda os demais para a lixeira. Devolve entryIds para desfazer. */
  async keepOne(keepId: string, removeIds: string[], merge: boolean): Promise<{ trashed: number; entryIds: string[] }> {
    const ids = [...new Set(removeIds.map(String))].filter((i) => i !== String(keepId));
    if (!ids.length) throw new AppError('INVALID', 'Selecione ao menos um favorito para excluir.');
    const keeper = await bookmarksRepo.get(String(keepId));
    if (!keeper) throw new AppError('NOT_FOUND', 'Favorito que deveria ficar não encontrado.');
    if (merge) {
      const others = (await Promise.all(ids.map((i) => bookmarksRepo.get(i)))).filter((b): b is Bookmark => !!b);
      const m = mergeMetadata(keeper, others);
      await this.d.updateBookmark(keeper.id, { tags: m.tags, description: m.description ?? '', notes: m.notes ?? '' });
      if (m.createdAt !== keeper.createdAt || m.excluded !== keeper.excluded) {
        const cur = (await bookmarksRepo.get(keeper.id)) as Bookmark;
        await withTx(['bookmarks'], 'readwrite', (tx) => bookmarksRepo.put(tx, { ...cur, createdAt: m.createdAt, excluded: m.excluded }));
        this.c.bus.emit('bookmark');
      }
    }
    return this.d.removeBookmarks(ids);
  }

  // ───── Entre duas pastas ─────
  async compare(aId: string, bId: string, mode: CompareMode, subfolders: boolean): Promise<Comparison & { paths: Record<string, string> }> {
    if (!['equivalent', 'identical', 'samePage'].includes(mode)) throw new AppError('INVALID', 'Modo de comparação inválido.');
    const fs = await foldersRepo.all();
    for (const id of [aId, bId]) if (!fs.some((f) => f.id === id)) throw new AppError('NOT_FOUND', 'Pasta não encontrada.');
    const all = await bookmarksRepo.all();
    const scope = (root: string): Set<string> => { const s = new Set([root]); if (subfolders) for (let grew = true; grew;) { grew = false; for (const f of fs) if (f.parentId && s.has(f.parentId) && !s.has(f.id)) { s.add(f.id); grew = true; } } return s; };
    const sa = scope(aId), sb = scope(bId);
    const r = compareSets(all.filter((b) => sa.has(b.folderId)), all.filter((b) => sb.has(b.folderId)), mode, await this.norm());
    return { ...r, paths: await this.paths() };
  }

  // ───── Excluídos (não verificar automaticamente) ─────
  async setExcludedMany(ids: string[], value: boolean): Promise<{ changed: number }> {
    let changed = 0;
    await withTx(['bookmarks'], 'readwrite', async (tx) => {
      for (const id of [...new Set(ids.map(String))]) {
        const b = await bookmarksRepo.get(id, tx); if (!b || !!b.excluded === !!value) continue;
        await bookmarksRepo.put(tx, { ...b, excluded: value ? true : undefined, updatedAt: this.c.now() }); changed++;
      }
    });
    if (changed) this.c.bus.emit('bookmark');
    return { changed };
  }

  // ───── Classificador de recursos ─────
  private cJob: ClassifyJob = cIdle();
  private cCtl: AbortController | null = null;

  /** A tag de sistema `resources` (sempre existe; ver TagService.ensureSystem). */
  private async resourcesTag(): Promise<Tag> {
    const t = (await tagsRepo.all()).find((x) => x.system === 'resources');
    if (t) return t;
    const all = await this.d.ensureSystemTags();
    return all.find((x) => x.system === 'resources') as Tag;
  }
  classifyStatus(): ClassifyJob { return { ...this.cJob, skipped: { ...this.cJob.skipped }, byKind: { ...this.cJob.byKind } }; }
  classifyCancel(): void { this.cCtl?.abort(); }

  /** Lê só os cabeçalhos: HEAD e, se o servidor não aceitar, GET cancelado assim que a resposta chega (o corpo nunca é baixado). */
  private async probe(url: string, signal: AbortSignal): Promise<ResourceHeaders | null> {
    for (const method of ['HEAD', 'GET'] as const) {
      const ctl = new AbortController(); const t = setTimeout(() => ctl.abort(), TIMEOUT_MS); const ab = () => ctl.abort(); signal.addEventListener('abort', ab);
      try {
        const res = await this.d.fetcher(url, { method, mode: 'cors', signal: ctl.signal });
        void res.body?.cancel().catch(() => undefined);
        const h = { contentType: res.headers.get('content-type'), contentDisposition: res.headers.get('content-disposition') };
        if (method === 'HEAD' && (res.status === 405 || res.status === 501 || res.status === 403 || (!h.contentType && !h.contentDisposition))) continue; // HEAD mal suportado: confirma com GET
        return h;
      } catch { /* tenta o próximo método */ } finally { clearTimeout(t); signal.removeEventListener('abort', ab); }
    }
    return null;
  }

  /** Percorre os favoritos e aplica a tag `resources` aos que levam direto a um arquivo. Roda em segundo plano (a página consulta `classifyStatus`). */
  async classifyStart(o: Partial<ClassifyOptions> = {}): Promise<ClassifyJob> {
    if (this.cJob.running) throw new AppError('CONFLICT', 'O classificador já está em andamento.');
    if (!(await this.d.hasHostAccess())) throw new AppError('PERMISSION', 'Falta a permissão de acesso aos sites. Clique em “Classificar” de novo e permita.');
    const st = await this.c.settings();
    const opt: ClassifyOptions = { skipBroken: o.skipBroken ?? st.classifier.skipBroken, skipBlocked: o.skipBlocked ?? st.classifier.skipBlocked, skipRedirected: o.skipRedirected ?? st.classifier.skipRedirected };
    const [all, folders, tags, results, tag] = await Promise.all([bookmarksRepo.all(), foldersRepo.all(), tagsRepo.all(), this.results(), this.resourcesTag()]);
    const fm = new Map(folders.map((f) => [f.id, f])), tm = new Map(tags.map((t) => [t.id, t]));
    const job = { ...cIdle(), running: true, startedAt: this.c.now() }; const run: Bookmark[] = [];
    for (const b of all) {
      if (!/^https?:/i.test(b.url)) continue;
      if (b.tags.includes(tag.id)) { job.already++; continue; }
      if (b.metadata.notResource === true) { job.skipped.rejected++; continue; }
      if (isExcluded(b, fm, tm, false)) { job.skipped.excluded++; continue; }
      if (!st.links.allowPrivateHosts && isPrivateHost(b.url)) { job.skipped.private++; continue; }
      if (opt.skipBroken && b.status === 'broken') { job.skipped.broken++; continue; }
      if (opt.skipRedirected && b.status === 'redirect') { job.skipped.redirected++; continue; }
      if (opt.skipBlocked && results[b.id]?.state === 'blocked' && results[b.id].url === b.url) { job.skipped.blocked++; continue; }
      run.push(b);
    }
    job.total = run.length; this.cJob = job; this.cCtl = new AbortController(); const signal = this.cCtl.signal;
    let i = 0; let sinceEmit = 0;
    const worker = async () => {
      while (!signal.aborted) {
        const b = run[i++]; if (!b) return;
        try {
          const headers = await this.probe(b.url, signal); if (signal.aborted) return;
          if (!headers) job.noResponse++;
          const hit = detectResource(b.url, headers);
          if (hit) { await this.tagResource(b.id, tag.id, hit); job.found++; job.byKind[hit.kind] = (job.byKind[hit.kind] ?? 0) + 1; if (++sinceEmit >= 25) { sinceEmit = 0; this.c.bus.emit('bookmark', 'tag'); } }
        } catch { job.errors++; }
        job.done++;
      }
    };
    void Promise.all(Array.from({ length: Math.max(1, Math.min(CONCURRENCY, run.length)) }, worker)).finally(() => {
      this.cJob.cancelled = signal.aborted || undefined; this.cJob.running = false; this.cJob.finishedAt = this.c.now(); this.c.bus.emit('bookmark', 'tag', 'meta');
    });
    return this.classifyStatus();
  }
  private async tagResource(id: string, tagId: string, hit: ResourceHit): Promise<void> {
    await withTx(['bookmarks'], 'readwrite', async (tx) => {
      const b = await bookmarksRepo.get(id, tx); if (!b) return;
      const { notResource: _n, ...metadata } = b.metadata; void _n;
      await bookmarksRepo.put(tx, { ...b, tags: [...new Set([...b.tags, tagId])], metadata: { ...metadata, resourceKind: hit.kind, resourceSource: hit.source }, updatedAt: this.c.now() });
    });
  }

  /** Favoritos com a tag `resources`, com a categoria (guardada pelo classificador ou deduzida da URL). */
  async resourceList(): Promise<{ rows: Array<{ bookmark: Bookmark; kind: ResourceKind; source?: ResourceSource }>; paths: Record<string, string> }> {
    const tag = await this.resourcesTag();
    const bms = await bookmarksRepo.byIndex('tags', tag.id);
    const rows = bms.map((b) => {
      const k = b.metadata.resourceKind; const kind: ResourceKind = isResourceKind(k) ? k : resourceKindByUrl(b.url) ?? 'other';
      const src = b.metadata.resourceSource; const source: ResourceSource | undefined = src === 'url' || src === 'content-type' || src === 'content-disposition' ? src : undefined; return { bookmark: b, kind, source };
    }).sort((a, b) => a.bookmark.title.localeCompare(b.bookmark.title, 'pt-BR'));
    return { rows, paths: await this.paths() };
  }
  /** “Não é recurso”: tira a tag (o favorito e o endereço ficam como estão) e o classificador não marca de novo. */
  async removeResourceTag(ids: string[]): Promise<{ changed: number }> {
    const tag = await this.resourcesTag(); let changed = 0;
    await withTx(['bookmarks'], 'readwrite', async (tx) => {
      for (const id of [...new Set(ids.map(String))]) {
        const b = await bookmarksRepo.get(id, tx); if (!b || !b.tags.includes(tag.id)) continue;
        const { resourceKind: _k, resourceSource: _s, ...metadata } = b.metadata; void _k; void _s;
        await bookmarksRepo.put(tx, { ...b, tags: b.tags.filter((t) => t !== tag.id), metadata: { ...metadata, notResource: true }, updatedAt: this.c.now() }); changed++;
      }
    });
    if (changed) this.c.bus.emit('bookmark', 'tag');
    return { changed };
  }

  // ───── Links ─────
  async results(): Promise<Record<string, LinkResult>> { return (await metaRepo.get<Record<string, LinkResult>>(RESULTS_KEY)) ?? {}; }
  /** Resultados já ligados ao favorito (título, pasta…); resultados de favoritos que não existem mais são ignorados. */
  async linkReport(): Promise<{ rows: Array<{ result: LinkResult; bookmark: Bookmark }>; paths: Record<string, string> }> {
    const [res, bms] = await Promise.all([this.results(), bookmarksRepo.all()]);
    const by = new Map(bms.map((b) => [b.id, b]));
    const rows = Object.values(res).flatMap((r) => { const b = by.get(r.bookmarkId); return b ? [{ result: r, bookmark: b }] : []; });
    return { rows, paths: await this.paths() };
  }
  status(): JobStatus { return { ...this.job }; }
  cancel(): void { this.ctl?.abort(); }

  /** Inicia a verificação em segundo plano (a página consulta `status`). `ids` omitido = todos. */
  async start(opts: { ids?: string[]; skipExcluded?: boolean }): Promise<JobStatus> {
    if (this.job.running) throw new AppError('CONFLICT', 'Já há uma verificação em andamento.');
    // Sem a permissão, o navegador bloqueia a leitura das respostas e TODO link pareceria funcionar: melhor recusar.
    if (!(await this.d.hasHostAccess())) throw new AppError('PERMISSION', 'Falta a permissão de acesso aos sites. Clique em “Verificar” de novo e permita.');
    const st = await this.c.settings();
    const [all, folders, tags] = await Promise.all([bookmarksRepo.all(), foldersRepo.all(), tagsRepo.all()]);
    const want = opts.ids ? new Set(opts.ids.map(String)) : null;
    const sel = selectCheckable(all.filter((b) => !want || want.has(b.id)), { folders: new Map(folders.map((f) => [f.id, f])), tags: new Map(tags.map((t) => [t.id, t])), skipAssets: st.automation.skipAssets, allowPrivate: st.links.allowPrivateHosts, skipExcluded: opts.skipExcluded !== false });
    this.ctl = new AbortController();
    this.job = { running: true, total: sel.run.length, done: 0, skippedExcluded: sel.skippedExcluded.length, skippedPrivate: sel.skippedPrivate.length, startedAt: this.c.now() };
    const prev = await this.results(); const buffer: Record<string, LinkResult> = { ...prev };
    const signal = this.ctl.signal; let sinceSave = 0;
    // `status` do favorito: quem foi ignorado nesta verificação volta a `not verify`; quem foi analisado recebe o resultado mais recente.
    const pending = new Map<string, LinkStatus>([...sel.skippedExcluded, ...sel.skippedPrivate].map((b) => [b.id, 'not verify' as const]));
    const flushStatus = async () => { if (!pending.size) return; const batch = new Map(pending); pending.clear(); await this.writeStatus(batch); };
    await flushStatus();
    const save = async () => { await metaRepo.put(RESULTS_KEY, buffer); await flushStatus(); };
    void (async () => {
      try {
        await runChecks(sel.run, this.d.fetcher, { timeoutMs: TIMEOUT_MS, allowPrivate: st.links.allowPrivateHosts }, CONCURRENCY, async (r) => {
          buffer[r.bookmarkId] = { ...r, ignored: prev[r.bookmarkId]?.ignored && prev[r.bookmarkId].state === r.state ? true : undefined };
          pending.set(r.bookmarkId, linkStatusOf(r));
          this.job.done++; if (++sinceSave >= 20) { sinceSave = 0; await save(); this.c.bus.emit('meta'); }
        }, signal);
      } finally {
        this.job.cancelled = signal.aborted || undefined; this.job.running = false; this.job.finishedAt = this.c.now();
        await save().catch(() => undefined); this.c.bus.emit('meta', 'bookmark');
      }
    })();
    return this.status();
  }

  /** Grava `status` nos favoritos (sem mexer em `updatedAt`: não é edição do usuário). */
  private async writeStatus(batch: ReadonlyMap<string, LinkStatus>): Promise<void> {
    await withTx(['bookmarks'], 'readwrite', async (tx) => {
      for (const [id, status] of batch) { const b = await bookmarksRepo.get(id, tx); if (b && b.status !== status) await bookmarksRepo.put(tx, { ...b, status }); }
    });
  }

  /** Ações da lista de resultados. */
  async linkAction(action: 'useFinalUrl' | 'ignore' | 'unignore' | 'forget', ids: string[]): Promise<{ changed: number }> {
    const res = await this.results(); let changed = 0;
    for (const id of [...new Set(ids.map(String))]) {
      const r = res[id]; if (!r) continue;
      if (action === 'useFinalUrl') { if (!r.finalUrl) continue; await this.d.updateBookmark(id, { url: r.finalUrl }); delete res[id]; changed++; }
      else if (action === 'forget') { delete res[id]; await this.writeStatus(new Map([[id, 'not verify' as const]])); changed++; }
      else { res[id] = { ...r, ignored: action === 'ignore' ? true : undefined }; changed++; }
    }
    await metaRepo.put(RESULTS_KEY, res); this.c.bus.emit('meta');
    return { changed };
  }
}
