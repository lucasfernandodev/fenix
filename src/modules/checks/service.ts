import { AppError } from '@/core/errors';
import { newId } from '@/core/ids';
import type { Bookmark, Folder, Tag } from '@/core/types';
import { withTx } from '@/database/db';
import { bookmarksRepo, foldersRepo, metaRepo, tagsRepo } from '@/database/repositories';
import type { NormalizeOptions } from '@/core/utils/url';
import type { Ctx } from '../shared-context';
import { assetKindByContentType, assetKindByUrl, type AssetKind } from './assets';
import { compareSets, findDuplicates, mergeMetadata, sortGroups, type CompareMode, type Comparison, type Criterion, type DupGroup, type GroupSort } from './duplicates';
import { runChecks, selectCheckable, type Fetcher, type LinkResult } from './links';

export interface ChecksDeps { ctx: Ctx; hasHostAccess: () => Promise<boolean>; fetcher: Fetcher; removeBookmarks: (ids: string[]) => Promise<{ trashed: number; entryIds: string[] }>; updateBookmark: (id: string, patch: { url?: string; tags?: string[]; description?: string; notes?: string }) => Promise<Bookmark> }
export interface JobStatus { running: boolean; total: number; done: number; skippedExcluded: number; skippedPrivate: number; startedAt: number; finishedAt?: number; cancelled?: boolean }
export interface AssetCandidate { bookmark: Bookmark; kind: AssetKind; source: 'url' | 'content-type' }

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
    const groups = sortGroups(findDuplicates(await bookmarksRepo.all(), criterion, await this.norm(), threshold), sort);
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

  // ───── Classificador de assets ─────
  private async assetsTag(create: boolean): Promise<Tag | undefined> {
    const ex = (await tagsRepo.all()).find((t) => t.system === 'assets');
    if (ex || !create) return ex;
    const now = this.c.now(); const tag: Tag = { id: newId(), name: 'assets', color: '#8b8b8b', system: 'assets', description: 'Arquivos que não são páginas (imagens, PDFs…). Não são verificados automaticamente.', createdAt: now, updatedAt: now };
    await withTx(['tags'], 'readwrite', (tx) => tagsRepo.put(tx, tag)); this.c.bus.emit('tag');
    return tag;
  }
  async assetCandidates(): Promise<{ candidates: AssetCandidate[]; marked: Bookmark[] }> {
    const [bms, tag, results] = await Promise.all([bookmarksRepo.all(), this.assetsTag(false), this.results()]);
    const candidates: AssetCandidate[] = []; const marked: Bookmark[] = [];
    for (const b of bms) {
      if (tag && b.tags.includes(tag.id)) { marked.push(b); continue; }
      if (b.metadata.notAsset === true) continue;
      const byUrl = assetKindByUrl(b.url);
      if (byUrl) { candidates.push({ bookmark: b, kind: byUrl, source: 'url' }); continue; }
      const byCt = assetKindByContentType(results[b.id]?.contentType);
      if (byCt) candidates.push({ bookmark: b, kind: byCt, source: 'content-type' });
    }
    return { candidates, marked };
  }
  async markAssets(ids: string[]): Promise<{ changed: number }> {
    const tag = (await this.assetsTag(true)) as Tag; let changed = 0;
    await withTx(['bookmarks'], 'readwrite', async (tx) => {
      for (const id of [...new Set(ids.map(String))]) {
        const b = await bookmarksRepo.get(id, tx); if (!b) continue;
        const { notAsset: _n, ...metadata } = b.metadata; void _n;
        if (b.tags.includes(tag.id) && b.metadata.notAsset === undefined) continue;
        await bookmarksRepo.put(tx, { ...b, tags: [...new Set([...b.tags, tag.id])], metadata, updatedAt: this.c.now() }); changed++;
      }
    });
    if (changed) this.c.bus.emit('bookmark', 'tag');
    return { changed };
  }
  /** "Não é asset": tira o marcador (se houver) e nunca mais sugere. */
  async notAssets(ids: string[]): Promise<{ changed: number }> {
    const tag = await this.assetsTag(false); let changed = 0;
    await withTx(['bookmarks'], 'readwrite', async (tx) => {
      for (const id of [...new Set(ids.map(String))]) {
        const b = await bookmarksRepo.get(id, tx); if (!b) continue;
        await bookmarksRepo.put(tx, { ...b, tags: tag ? b.tags.filter((t) => t !== tag.id) : b.tags, metadata: { ...b.metadata, notAsset: true }, updatedAt: this.c.now() }); changed++;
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
    const save = () => metaRepo.put(RESULTS_KEY, buffer);
    void (async () => {
      try {
        await runChecks(sel.run, this.d.fetcher, { timeoutMs: TIMEOUT_MS, allowPrivate: st.links.allowPrivateHosts }, CONCURRENCY, async (r) => {
          buffer[r.bookmarkId] = { ...r, ignored: prev[r.bookmarkId]?.ignored && prev[r.bookmarkId].state === r.state ? true : undefined };
          this.job.done++; if (++sinceSave >= 20) { sinceSave = 0; await save(); this.c.bus.emit('meta'); }
        }, signal);
      } finally {
        this.job.cancelled = signal.aborted || undefined; this.job.running = false; this.job.finishedAt = this.c.now();
        await save().catch(() => undefined); this.c.bus.emit('meta');
      }
    })();
    return this.status();
  }

  /** Ações da lista de resultados. */
  async linkAction(action: 'useFinalUrl' | 'ignore' | 'unignore' | 'forget', ids: string[]): Promise<{ changed: number }> {
    const res = await this.results(); let changed = 0;
    for (const id of [...new Set(ids.map(String))]) {
      const r = res[id]; if (!r) continue;
      if (action === 'useFinalUrl') { if (!r.finalUrl) continue; await this.d.updateBookmark(id, { url: r.finalUrl }); delete res[id]; changed++; }
      else if (action === 'forget') { delete res[id]; changed++; }
      else { res[id] = { ...r, ignored: action === 'ignore' ? true : undefined }; changed++; }
    }
    await metaRepo.put(RESULTS_KEY, res); this.c.bus.emit('meta');
    return { changed };
  }
}
