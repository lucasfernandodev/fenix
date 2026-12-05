import { SYSTEM_TAG_NAMES } from '../tags/system';
import { APP_VERSION } from '@/core/constants';
import { AppError } from '@/core/errors';
import { newId } from '@/core/ids';
import type { BackupInfo, Bookmark, Folder, Tag } from '@/core/types';
import { getDomain, normalizeUrl } from '@/core/utils/url';
import { withTx } from '@/database/db';
import { bookmarksRepo, foldersRepo, metaRepo, tagsRepo } from '@/database/repositories';
import type { Ctx } from '../shared-context';
import type { Settings } from '@/modules/settings/registry';
import { BackupStore, DAY_MS, checksum } from './backups';
import { buildBackup, parseBackup } from './backup';
import { buildNetscapeHtml, parseNetscapeHtml } from './netscape';
import { buildSettingsFile, planSettings, settingsPatch, type SettingsPlan } from './settings-file';
import type { ImportBookmark, ImportFolder, ParsedImport, Report, Strategy } from './types';

const MAX_TEXT = 80_000_000;
const STRATEGIES: readonly Strategy[] = ['skip', 'merge', 'update', 'all'];
const ROOT_NAMES: Record<string, string[]> = {
  '1': ['bookmarks bar', 'bookmarks toolbar', 'barra de favoritos'],
  '2': ['other bookmarks', 'other favorites', 'outros favoritos'],
  '3': ['mobile bookmarks', 'favoritos para dispositivos móveis'],
};
const lc = (s: string) => s.trim().toLowerCase();

export type Kind = 'backup' | 'html' | 'settings' | 'unknown';
export interface Inspection {
  kind: Kind; report: Report;
  counts?: { folders: number; bookmarks: number; tags: number };
  /** pastas de topo do arquivo, para importar só algumas */
  tops?: Array<{ key: string; name: string; bookmarks: number }>;
  hasPreferences?: boolean;
  settings?: { entries: SettingsPlan['entries']; impacts: SettingsPlan['impacts']; missing: number };
}
export interface ImportOptions { mode?: 'folder' | 'merge'; strategy?: Strategy; only?: string[]; destFolderId?: string; withPreferences?: boolean; confirmed?: string[]; missing?: 'keep' | 'default' }
export interface LastImport { at: number; mode: 'folder' | 'merge'; sig: string; backupId?: string; folderName?: string; importFolderId?: string; createdBookmarks: string[]; createdFolders: string[]; createdTags: string[]; before: Bookmark[] }
export interface LastImportInfo { at: number; mode: 'folder' | 'merge'; folderName?: string; created: number; updated: number; foldersCreated: number; tagsCreated: number; backupId?: string }
export interface ImportResult { mode: 'folder' | 'merge'; undoable: boolean; created: number; skipped: number; merged: number; updated: number; foldersCreated: number; tagsCreated: number; preferences?: boolean; safetyBackup?: string }

export function detect(text: string): Kind {
  const t = text.trimStart();
  if (t.startsWith('{')) { try { const f = (JSON.parse(t) as { format?: unknown }).format; return f === 'fenix-backup' ? 'backup' : f === 'fenix-settings' ? 'settings' : 'unknown'; } catch { return 'unknown'; } }
  return /<DL/i.test(t) ? 'html' : 'unknown';
}
const flatten = (prefs: unknown): Record<string, unknown> => {
  const out: Record<string, unknown> = {};
  if (prefs && typeof prefs === 'object' && !Array.isArray(prefs)) for (const [m, g] of Object.entries(prefs)) if (g && typeof g === 'object' && !Array.isArray(g)) for (const [k, v] of Object.entries(g)) out[`${m}.${k}`] = v;
  return out;
};

export interface IoDeps { removeFolder: (id: string) => Promise<{ bookmarks: number }>; removeBookmarks: (ids: string[]) => Promise<unknown>; ctx: Ctx; settings: { get(): Promise<Settings>; update(p: unknown): Promise<Settings> }; noteExport: () => Promise<void> }

export class IoService {
  readonly backups: BackupStore;
  constructor(private d: IoDeps) { this.backups = new BackupStore(d.ctx.now); this.watch(); }
  private get c() { return this.d.ctx; }

  private async snapshot() { return withTx(['folders', 'bookmarks', 'tags'], 'readonly', async (tx) => ({ folders: await foldersRepo.all(tx), bookmarks: await bookmarksRepo.all(tx), tags: await tagsRepo.all(tx) })); }
  private stamp = (): string => new Date(this.c.now()).toISOString().slice(0, 10);

  private async backupText(): Promise<string> {
    const s = await this.snapshot();
    return JSON.stringify(buildBackup({ ...s, settings: await this.d.settings.get(), version: APP_VERSION, now: this.c.now() }), null, 1);
  }
  async exportBackup(): Promise<{ filename: string; text: string }> { const text = await this.backupText(); await this.d.noteExport(); return { filename: `fenix-backup-${this.stamp()}.json`, text }; }
  async exportSettings(): Promise<{ filename: string; text: string }> {
    const unknown = (await metaRepo.get<Record<string, unknown>>('unknownSettings')) ?? {};
    const text = JSON.stringify(buildSettingsFile(await this.d.settings.get(), APP_VERSION, this.c.now(), unknown), null, 1);
    await this.d.noteExport(); return { filename: `fenix-configuracoes-${this.stamp()}.json`, text };
  }
  async exportHtml(only?: string[]): Promise<{ filename: string; text: string }> {
    const s = await this.snapshot();
    const text = buildNetscapeHtml({ ...s, version: APP_VERSION, only: Array.isArray(only) ? only.map(String) : undefined });
    await this.d.noteExport(); return { filename: `fenix-favoritos-${this.stamp()}.html`, text };
  }

  private parse(text: string): ParsedImport | null {
    if (typeof text !== 'string' || text.length > MAX_TEXT) throw new AppError('INVALID', 'Arquivo grande demais ou ilegível.');
    const k = detect(text);
    return k === 'backup' ? parseBackup(text, APP_VERSION) : k === 'html' ? parseNetscapeHtml(text, APP_VERSION) : null;
  }

  /** Resumo ANTES de executar: nada é alterado. */
  async inspect(text: string): Promise<Inspection> {
    if (typeof text !== 'string' || text.length > MAX_TEXT) throw new AppError('INVALID', 'Arquivo grande demais ou ilegível.');
    const kind = detect(text);
    if (kind === 'settings') { const plan = planSettings(text, await this.d.settings.get(), APP_VERSION); return { kind, report: plan.report, settings: { entries: plan.entries, impacts: plan.impacts, missing: plan.missing.length } }; }
    const p = this.parse(text);
    if (!p) { const r: Report = { errors: ['Formato não reconhecido. Use um backup JSON, um arquivo de configurações ou um HTML de favoritos.'], warnings: [], partial: false, dropped: 0 }; return { kind: 'unknown', report: r }; }
    const tops = p.folders.filter((f) => f.parentKey === null).map((f) => ({ key: f.key, name: f.name, bookmarks: this.under(p, f.key).length }));
    return { kind: p.kind, report: p.report, counts: { folders: p.folders.length, bookmarks: p.bookmarks.length, tags: p.tags.length }, tops, hasPreferences: p.kind === 'backup' && Object.keys(flatten(p.preferences)).length > 0 };
  }
  private under(p: ParsedImport, key: string): ImportBookmark[] {
    const keys = new Set([key]); let grew = true;
    while (grew) { grew = false; for (const f of p.folders) if (f.parentKey && keys.has(f.parentKey) && !keys.has(f.key)) { keys.add(f.key); grew = true; } }
    return p.bookmarks.filter((b) => keys.has(b.folderKey));
  }

  async applySettings(text: string, o: ImportOptions): Promise<{ applied: number }> {
    const cur = await this.d.settings.get();
    const plan = planSettings(text, cur, APP_VERSION);
    return this.commitSettings(plan, o);
  }
  private async commitSettings(plan: SettingsPlan, o: ImportOptions): Promise<{ applied: number }> {
    if (plan.report.errors.length) throw new AppError('INVALID', plan.report.errors[0]);
    const need = plan.impacts.map((i) => i.key).filter((k) => !(o.confirmed ?? []).includes(k));
    if (need.length) throw new AppError('INVALID', `Confirme os impactos antes de aplicar: ${need.join(', ')}.`);
    const patch = settingsPatch(plan, o.missing === 'default' ? 'default' : 'keep');
    const unknown = plan.entries.filter((e) => e.status === 'unknown');
    if (unknown.length) { const prev = (await metaRepo.get<Record<string, unknown>>('unknownSettings')) ?? {}; for (const e of unknown) prev[e.key] = e.value; await metaRepo.put('unknownSettings', prev); }
    await this.d.settings.update(patch); // sanitizeSettings + um único put
    return { applied: plan.entries.filter((e) => e.status === 'valid').length };
  }

  /**
   * Importa favoritos (backup ou HTML), sempre respeitando a ordem do arquivo.
   * Modo "folder" (padrão, como o Chrome): tudo entra numa pasta nova "Importados em …" — nada existente é tocado e desfazer é apagar essa pasta.
   * Modo "merge": entra nas pastas existentes (duplicata = mesma URL na mesma pasta); faz backup antes e guarda o que mudou para desfazer.
   */
  async importBookmarks(text: string, o: ImportOptions): Promise<ImportResult> {
    const mode: 'folder' | 'merge' = o.mode === 'merge' ? 'merge' : 'folder';
    const strategy = STRATEGIES.includes(o.strategy as Strategy) ? (o.strategy as Strategy) : (await this.d.settings.get()).importExport.defaultStrategy;
    const parsed = this.parse(text);
    if (!parsed) throw new AppError('INVALID', 'Este arquivo não contém favoritos para importar.');
    if (parsed.report.errors.length) throw new AppError('INVALID', parsed.report.errors[0]);
    const only = Array.isArray(o.only) && o.only.length ? new Set(o.only.map(String)) : null;
    const byKey = new Map(parsed.folders.map((x) => [x.key, x]));
    const keep = new Set<string>();
    for (const f of parsed.folders) { let top: ImportFolder | undefined = f; while (top?.parentKey) top = byKey.get(top.parentKey); if (!only || (top && only.has(top.key))) keep.add(f.key); }
    if (!parsed.bookmarks.some((b) => keep.has(b.folderKey))) throw new AppError('INVALID', 'Nenhum favorito selecionado para importar.');
    await this.dropLast(); // uma nova importação substitui a anterior (e o backup dela deixa de ser necessário)
    let backupId: string | undefined;
    if (mode === 'merge' && (await bookmarksRepo.count()) > 0) { backupId = (await this.backups.add(await this.backupText(), 'pre-import')).id; await this.backups.prune((await this.d.settings.get()).backup.keepCount); }
    this.importing = true;
    let out: { res: ImportResult; rec: Omit<LastImport, 'sig' | 'at' | 'mode' | 'backupId'> };
    try {
      out = await this.c.engine.exclusive('io.import', () => this.apply(parsed, keep, mode, strategy, o.destFolderId));
      const touched = out.res.created + out.res.updated + out.res.merged + out.res.foldersCreated;
      if (touched > 0) await metaRepo.put('lastImport', { ...out.rec, at: this.c.now(), mode, backupId, sig: await this.signature() } satisfies LastImport);
      else if (backupId) await this.backups.remove(backupId);
    } finally { this.importing = false; }
    if (o.withPreferences && parsed.kind === 'backup') { const plan = planSettings(JSON.stringify({ format: 'fenix-settings', formatVersion: 1, settings: flatten(parsed.preferences) }), await this.d.settings.get(), APP_VERSION); await this.commitSettings(plan, { confirmed: plan.impacts.map((i) => i.key), missing: 'keep' }); out.res.preferences = true; }
    this.c.bus.emit('bookmark', 'folder', 'tag', 'settings', 'backup');
    return { ...out.res, mode, undoable: (out.res.created + out.res.updated + out.res.merged + out.res.foldersCreated) > 0, safetyBackup: backupId };
  }

  private importing = false;
  private timer: ReturnType<typeof setTimeout> | null = null;
  private watch(): void {
    this.c.bus.subscribe((e) => {
      if (this.importing || !(e.includes('bookmark') || e.includes('folder'))) return;
      if (this.timer) clearTimeout(this.timer);
      this.timer = setTimeout(() => { void this.validateLast().catch(() => undefined); }, 1500);
    });
  }
  /** Assinatura de TUDO que o usuário pode mexer em favoritos e pastas (inclusive o que a importação criou). Qualquer mudança invalida o desfazer. */
  private async signature(): Promise<string> {
    const s = await withTx(['folders', 'bookmarks'], 'readonly', async (tx) => ({ folders: await foldersRepo.all(tx), bookmarks: await bookmarksRepo.all(tx) }));
    const rows = [
      ...s.bookmarks.map((b) => `b|${b.id}|${b.chromeBookmarkId ?? ''}|${b.folderId}|${b.position}|${b.title}|${b.url}|${[...b.tags].sort().join(',')}|${b.description ?? ''}|${b.notes ?? ''}|${b.excluded ? 1 : 0}`),
      ...s.folders.map((f) => `f|${f.id}|${f.parentId ?? ''}|${f.position}|${f.name}|${f.excluded ? 1 : 0}`),
    ].sort();
    return `${rows.length}:${checksum(rows.join('\n'))}`;
  }
  private async dropLast(): Promise<void> {
    const rec = await metaRepo.get<LastImport | null>('lastImport');
    if (!rec) return;
    await metaRepo.put('lastImport', null);
    if (rec.backupId) await this.backups.remove(rec.backupId).catch(() => undefined);
    this.c.bus.emit('backup');
  }
  /** Devolve a última importação só se NADA mudou desde então; senão descarta o registro e o backup de segurança dela. */
  private async validateLast(): Promise<LastImport | null> {
    const rec = await metaRepo.get<LastImport | null>('lastImport');
    if (!rec) return null;
    if ((await this.signature()) === rec.sig) return rec;
    await this.dropLast();
    return null;
  }
  async lastImport(): Promise<LastImportInfo | null> {
    const r = await this.validateLast();
    return r ? { at: r.at, mode: r.mode, folderName: r.folderName, created: r.createdBookmarks.length, updated: r.before.length, foldersCreated: r.createdFolders.length, tagsCreated: r.createdTags.length, backupId: r.backupId } : null;
  }
  /** Desfaz a última importação (só enquanto nada mudou). Itens vão para a lixeira quando ela está ligada. */
  async undoImport(): Promise<{ removedBookmarks: number; restored: number }> {
    const rec = await this.validateLast();
    if (!rec) throw new AppError('INVALID', 'Algo mudou nos favoritos depois da importação, então o desfazer deixou de valer.');
    const [folders, bookmarks] = await withTx(['folders', 'bookmarks'], 'readonly', async (tx) => [await foldersRepo.all(tx), await bookmarksRepo.all(tx)] as const);
    const fIds = new Set(folders.map((f) => f.id)); const fById = new Map(folders.map((f) => [f.id, f]));
    const createdF = new Set(rec.createdFolders.filter((id) => fIds.has(id)));
    const topF = [...createdF].filter((id) => { const p = fById.get(id)?.parentId; return !p || !createdF.has(p); });
    const bmIds = new Set(bookmarks.map((b) => b.id));
    const looseB = rec.createdBookmarks.filter((id) => bmIds.has(id) && !createdF.has(bookmarks.find((b) => b.id === id)?.folderId ?? ''));
    let removed = 0;
    if (looseB.length) { await this.d.removeBookmarks(looseB); removed += looseB.length; }
    for (const id of topF) { const r = await this.d.removeFolder(id); removed += r.bookmarks; }
    let restored = 0;
    if (rec.before.length) {
      await this.c.engine.exclusive('io.undo', async () => {
        const live = new Map((await bookmarksRepo.all()).map((b) => [b.id, b]));
        for (const old of rec.before) {
          const cur = live.get(old.id); if (!cur) continue;
          if (cur.chromeBookmarkId && cur.title !== old.title) { await this.c.chrome.update(cur.chromeBookmarkId, { title: old.title }); this.c.engine.guard.expect('changed', cur.chromeBookmarkId); }
          await withTx(['bookmarks'], 'readwrite', (tx) => bookmarksRepo.put(tx, { ...cur, title: old.title, tags: old.tags, description: old.description, notes: old.notes, excluded: old.excluded, updatedAt: this.c.now() }));
          restored++;
        }
      });
    }
    if (rec.createdTags.length) {
      const used = new Set((await bookmarksRepo.all()).flatMap((b) => b.tags));
      await withTx(['tags'], 'readwrite', async (tx) => { for (const t of rec.createdTags) if (!used.has(t)) await tagsRepo.delete(tx, t); });
    }
    await this.dropLast();
    this.c.bus.emit('bookmark', 'folder', 'tag', 'trash', 'backup');
    return { removedBookmarks: removed, restored };
  }

  private async apply(p: ParsedImport, keep: Set<string>, mode: 'folder' | 'merge', strategy: Strategy, destFolderId?: string): Promise<{ res: ImportResult; rec: Omit<LastImport, 'sig' | 'at' | 'mode' | 'backupId'> }> {
    const res: ImportResult = { created: 0, skipped: 0, merged: 0, updated: 0, foldersCreated: 0, tagsCreated: 0, mode, undoable: false };
    const snap = await this.snapshot();
    const folders = snap.folders; const fById = new Map(folders.map((f) => [f.id, f]));
    const childrenOf = (id: string | null) => folders.filter((f) => f.parentId === id);
    const roots = folders.filter((f) => f.parentId === null && f.chromeFolderId);
    const dest = destFolderId ? fById.get(String(destFolderId)) : undefined;
    if (destFolderId && !dest?.chromeFolderId) throw new AppError('NOT_FOUND', 'Pasta de destino não encontrada.');
    const fallback = roots.find((r) => r.chromeFolderId === '2') ?? roots[0];
    const base = dest ?? fallback;
    if (!base) throw new AppError('NOT_FOUND', 'Não há pasta de destino.');
    const rootFor = (f: ImportFolder): Folder | undefined => {
      const byNative = (n: string) => roots.find((r) => r.chromeFolderId === n);
      if (f.root && byNative(f.root)) return byNative(f.root);
      if (f.toolbar && byNative('1')) return byNative('1');
      for (const [n, names] of Object.entries(ROOT_NAMES)) if (names.includes(lc(f.name)) && byNative(n)) return byNative(n);
      return roots.find((r) => lc(r.name) === lc(f.name));
    };
    // 1) tags por nome
    const tagByName = new Map(snap.tags.map((t) => [lc(t.name), t]));
    const newTags: Tag[] = []; const now = this.c.now();
    const color = new Map(p.tags.map((t) => [lc(t.name), t]));
    const usedNames = new Map<string, string>();
    for (const b of p.bookmarks) if (keep.has(b.folderKey)) for (const t of b.tags) if (!usedNames.has(lc(t))) usedNames.set(lc(t), t);
    for (const [k, name] of usedNames) {
      if (tagByName.has(k) || SYSTEM_TAG_NAMES.has(k)) continue;
      const src = color.get(k);
      const t: Tag = { id: newId(), name: src?.name ?? name, color: src?.color ?? '#6ea8fe', description: src?.description, createdAt: now, updatedAt: now };
      newTags.push(t); tagByName.set(k, t); res.tagsCreated++;
    }
    const tagIds = (names: string[]) => [...new Set(names.flatMap((n) => { const t = tagByName.get(lc(n)); return t ? [t.id] : []; }))];
    // 2) percurso NA ORDEM DO ARQUIVO (pastas e favoritos misturados), criando no Chrome em sequência
    type Ctx2 = { native: string; internal: string | null; existing: boolean };
    const kids = new Map<string | null, Array<{ o: number; f?: ImportFolder; b?: ImportBookmark }>>();
    const push = (k: string | null, x: { o: number; f?: ImportFolder; b?: ImportBookmark }) => { const l = kids.get(k) ?? []; l.push(x); kids.set(k, l); };
    for (const f of p.folders) if (keep.has(f.key)) push(f.parentKey, { o: f.order, f });
    for (const b of p.bookmarks) if (keep.has(b.folderKey)) push(b.folderKey, { o: b.order, b });
    for (const l of kids.values()) l.sort((a, b) => a.o - b.o);
    const byFolder = new Map<string, Map<string, Bookmark>>();
    const existingIn = (fid: string) => { let m = byFolder.get(fid); if (!m) { m = new Map(); for (const b of snap.bookmarks.filter((x) => x.folderId === fid)) m.set(normalizeUrl(b.url), b); byFolder.set(fid, m); } return m; };
    const createdNativeFolders: string[] = []; const freshExcluded = new Set<string>();
    const nativeCreated = new Map<string, ImportBookmark>(); const updates = new Map<string, Bookmark>();
    const makeFolder = async (f: ImportFolder, parent: Ctx2): Promise<Ctx2> => {
      const hit = parent.existing && parent.internal ? childrenOf(parent.internal).find((c) => lc(c.name) === lc(f.name) && c.chromeFolderId) : undefined;
      if (hit) return { native: hit.chromeFolderId as string, internal: hit.id, existing: true };
      const node = await this.c.chrome.create({ parentId: parent.native, title: f.name }); this.c.engine.guard.expect('created', node.id);
      createdNativeFolders.push(node.id); if (f.excluded) freshExcluded.add(node.id); res.foldersCreated++;
      return { native: node.id, internal: null, existing: false };
    };
    const walk = async (key: string | null, ctx: Ctx2): Promise<void> => {
      for (const it of kids.get(key) ?? []) {
        if (it.f) { await walk(it.f.key, await makeFolder(it.f, ctx)); continue; }
        const b = it.b as ImportBookmark;
        const dup = mode === 'merge' && ctx.existing && ctx.internal ? existingIn(ctx.internal).get(normalizeUrl(b.url)) : undefined;
        if (dup && strategy !== 'all') {
          if (strategy === 'skip') { res.skipped++; continue; }
          const cur = updates.get(dup.id) ?? dup;
          const next: Bookmark = strategy === 'merge'
            ? { ...cur, tags: [...new Set([...cur.tags, ...tagIds(b.tags)])], description: cur.description || b.description, notes: cur.notes || b.notes, updatedAt: now }
            : { ...cur, title: b.title, description: b.description ?? cur.description, notes: b.notes ?? cur.notes, tags: b.tags.length ? tagIds(b.tags) : cur.tags, excluded: b.excluded ?? cur.excluded, updatedAt: now };
          const same = (x: Bookmark, y: Bookmark) => x.title === y.title && (x.description ?? '') === (y.description ?? '') && (x.notes ?? '') === (y.notes ?? '') && !!x.excluded === !!y.excluded && [...x.tags].sort().join() === [...y.tags].sort().join();
          if (same(dup, next)) { res.skipped++; continue; } // nada mudaria: conta como pulado e não entra no desfazer
          if (!updates.has(dup.id)) { if (strategy === 'merge') res.merged++; else res.updated++; }
          updates.set(dup.id, next);
          continue;
        }
        const n = await this.c.chrome.create({ parentId: ctx.native, title: b.title, url: b.url }); this.c.engine.guard.expect('created', n.id); nativeCreated.set(n.id, b);
      }
    };
    let importFolderName: string | undefined;
    if (mode === 'folder') {
      const d = new Date(now), z = (n: number) => String(n).padStart(2, '0');
      importFolderName = `Importados em ${d.getFullYear()}-${z(d.getMonth() + 1)}-${z(d.getDate())} ${z(d.getHours())}:${z(d.getMinutes())}`; // sem "/": não confunde com o separador de caminhos
      const node = await this.c.chrome.create({ parentId: base.chromeFolderId as string, title: importFolderName }); this.c.engine.guard.expect('created', node.id);
      createdNativeFolders.push(node.id); res.foldersCreated++;
      await walk(null, { native: node.id, internal: null, existing: false });
    } else {
      for (const top of (kids.get(null) ?? []).flatMap((x) => (x.f ? [x.f] : []))) {
        const rt = dest ? undefined : rootFor(top);
        if (rt) await walk(top.key, { native: rt.chromeFolderId as string, internal: rt.id, existing: true });
        else await walk(top.key, await makeFolder(top, { native: base.chromeFolderId as string, internal: base.id, existing: true }));
      }
    }
    const before: Bookmark[] = [];
    for (const u of updates.values()) {
      const old = snap.bookmarks.find((b) => b.id === u.id) as Bookmark; before.push(old);
      if (old.chromeBookmarkId && old.title !== u.title) { await this.c.chrome.update(old.chromeBookmarkId, { title: u.title }); this.c.engine.guard.expect('changed', old.chromeBookmarkId); }
    }
    await this.c.engine.reconcileNow();
    // 3) metadados do Fenix em uma única transação
    const after = await this.snapshot();
    const bookmarkByNative = new Map(after.bookmarks.flatMap((b) => (b.chromeBookmarkId ? [[b.chromeBookmarkId, b] as const] : [])));
    const folderByNative = new Map(after.folders.flatMap((f) => (f.chromeFolderId ? [[f.chromeFolderId, f] as const] : [])));
    const createdBookmarks: string[] = [];
    await withTx(['bookmarks', 'folders', 'tags'], 'readwrite', async (tx) => {
      for (const t of newTags) await tagsRepo.put(tx, t);
      for (const nid of freshExcluded) { const f = folderByNative.get(nid); if (f) await foldersRepo.put(tx, { ...f, excluded: true }); }
      for (const [nid, imp] of nativeCreated) {
        const rec = bookmarkByNative.get(nid); if (!rec) continue;
        await bookmarksRepo.put(tx, { ...rec, tags: tagIds(imp.tags), description: imp.description, notes: imp.notes, excluded: imp.excluded, createdAt: imp.createdAt ?? rec.createdAt, domain: getDomain(rec.url), updatedAt: now });
        createdBookmarks.push(rec.id); res.created++;
      }
      for (const u of updates.values()) { const live = after.bookmarks.find((b) => b.id === u.id); if (live) await bookmarksRepo.put(tx, { ...live, title: u.title, tags: u.tags, description: u.description, notes: u.notes, excluded: u.excluded, updatedAt: now }); }
    });
    const createdFolders = createdNativeFolders.flatMap((n) => { const f = folderByNative.get(n); return f ? [f.id] : []; });
    return { res, rec: { folderName: importFolderName, importFolderId: mode === 'folder' ? createdFolders[0] : undefined, createdBookmarks, createdFolders, createdTags: newTags.map((t) => t.id), before } };
  }

  // ---- backups automáticos ----
  async createBackup(reason: 'manual' | 'auto' = 'manual'): Promise<BackupInfo> {
    const info = await this.backups.add(await this.backupText(), reason);
    await this.backups.prune((await this.d.settings.get()).backup.keepCount);
    this.c.bus.emit('backup');
    return info;
  }
  /** Chamado pela rotina periódica: no máximo um backup automático por dia, e só se houver dados. */
  async autoBackupIfDue(): Promise<BackupInfo | null> {
    const st = await this.d.settings.get();
    if (!st.backup.enabled || (await bookmarksRepo.count()) === 0) return null;
    const last = (await this.backups.list()).find((b) => b.reason === 'auto');
    if (last && this.c.now() - last.createdAt < DAY_MS) return null;
    return this.createBackup('auto');
  }
  async restoreBackup(id: string, o: ImportOptions): Promise<ImportResult> { return this.importBookmarks(await this.backups.text(id), o); }
}
