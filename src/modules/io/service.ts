import { APP_VERSION } from '@/core/constants';
import { AppError } from '@/core/errors';
import { newId } from '@/core/ids';
import type { BackupInfo, Bookmark, Folder, Tag } from '@/core/types';
import { getDomain, normalizeUrl } from '@/core/utils/url';
import { withTx } from '@/database/db';
import { bookmarksRepo, foldersRepo, metaRepo, tagsRepo } from '@/database/repositories';
import type { Ctx } from '../shared-context';
import type { Settings } from '@/modules/settings/registry';
import { BackupStore, DAY_MS } from './backups';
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
export interface ImportOptions { strategy?: Strategy; only?: string[]; destFolderId?: string; withPreferences?: boolean; confirmed?: string[]; missing?: 'keep' | 'default' }
export interface ImportResult { created: number; skipped: number; merged: number; updated: number; foldersCreated: number; tagsCreated: number; preferences?: boolean; safetyBackup?: string }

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

export interface IoDeps { ctx: Ctx; settings: { get(): Promise<Settings>; update(p: unknown): Promise<Settings> }; noteExport: () => Promise<void> }

export class IoService {
  readonly backups: BackupStore;
  constructor(private d: IoDeps) { this.backups = new BackupStore(d.ctx.now); }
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

  /** Importa favoritos (backup ou HTML). Nunca apaga nada; duplicata = mesma URL normalizada na mesma pasta. */
  async importBookmarks(text: string, o: ImportOptions): Promise<ImportResult> {
    const strategy = STRATEGIES.includes(o.strategy as Strategy) ? (o.strategy as Strategy) : (await this.d.settings.get()).importExport.defaultStrategy;
    const parsed = this.parse(text);
    if (!parsed) throw new AppError('INVALID', 'Este arquivo não contém favoritos para importar.');
    if (parsed.report.errors.length) throw new AppError('INVALID', parsed.report.errors[0]);
    const only = Array.isArray(o.only) && o.only.length ? new Set(o.only.map(String)) : null;
    const keep = new Set<string>();
    for (const f of parsed.folders) { let top: ImportFolder | undefined = f; const byKey = new Map(parsed.folders.map((x) => [x.key, x])); while (top?.parentKey) top = byKey.get(top.parentKey); if (!only || (top && only.has(top.key))) keep.add(f.key); }
    const settings = await this.d.settings.get();
    let safetyBackup: string | undefined;
    if (settings.backup.enabled && (await bookmarksRepo.count()) > 0) { safetyBackup = (await this.backups.add(await this.backupText(), 'pre-import')).id; await this.backups.prune(settings.backup.keepCount); }
    const res = await this.c.engine.exclusive('io.import', () => this.apply(parsed, keep, strategy, o.destFolderId));
    if (o.withPreferences && parsed.kind === 'backup') { const plan = planSettings(JSON.stringify({ format: 'fenix-settings', formatVersion: 1, settings: flatten(parsed.preferences) }), await this.d.settings.get(), APP_VERSION); await this.commitSettings(plan, { confirmed: plan.impacts.map((i) => i.key), missing: 'keep' }); res.preferences = true; }
    this.c.bus.emit('bookmark', 'folder', 'tag', 'settings');
    return { ...res, safetyBackup };
  }

  private async apply(p: ParsedImport, keep: Set<string>, strategy: Strategy, destFolderId?: string): Promise<ImportResult> {
    const res: ImportResult = { created: 0, skipped: 0, merged: 0, updated: 0, foldersCreated: 0, tagsCreated: 0 };
    const snap = await this.snapshot();
    const folders = snap.folders; const fById = new Map(folders.map((f) => [f.id, f]));
    const childrenOf = (id: string | null) => folders.filter((f) => f.parentId === id);
    const roots = folders.filter((f) => f.parentId === null && f.chromeFolderId);
    const dest = destFolderId ? fById.get(String(destFolderId)) : undefined;
    if (destFolderId && !dest?.chromeFolderId) throw new AppError('NOT_FOUND', 'Pasta de destino não encontrada.');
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
    const wanted = new Map<string, { color?: string; description?: string }>();
    for (const t of p.tags) wanted.set(lc(t.name), { color: t.color, description: t.description });
    for (const b of p.bookmarks) for (const t of b.tags) if (!wanted.has(lc(t))) wanted.set(lc(t), {});
    const nameOf = new Map<string, string>(); for (const t of p.tags) nameOf.set(lc(t.name), t.name); for (const b of p.bookmarks) for (const t of b.tags) if (!nameOf.has(lc(t))) nameOf.set(lc(t), t);
    const usedTags = new Set(p.bookmarks.filter((b) => keep.has(b.folderKey)).flatMap((b) => b.tags.map(lc)));
    for (const [k, v] of wanted) {
      if (!usedTags.has(k) || tagByName.has(k) || k === 'assets') continue;
      const t: Tag = { id: newId(), name: nameOf.get(k) as string, color: v.color ?? '#6ea8fe', description: v.description, createdAt: now, updatedAt: now };
      newTags.push(t); tagByName.set(k, t); res.tagsCreated++;
    }
    // 2) pastas: reaproveita as existentes pelo nome (mesclar), cria as que faltam no Chrome
    const nativeOf = new Map<string, string>(); const internalOf = new Map<string, string | null>(); const fresh = new Set<string>(); const freshExcluded = new Map<string, boolean>();
    const kids = new Map<string | null, ImportFolder[]>(); for (const f of p.folders) if (keep.has(f.key)) { const l = kids.get(f.parentKey) ?? []; l.push(f); kids.set(f.parentKey, l); }
    const place = async (f: ImportFolder, parent: { native: string; internal: string | null; existing: boolean }): Promise<void> => {
      const hit = parent.existing && parent.internal ? childrenOf(parent.internal).find((c) => lc(c.name) === lc(f.name) && c.chromeFolderId) : undefined;
      let native: string; let internal: string | null; let existing: boolean;
      if (hit) { native = hit.chromeFolderId as string; internal = hit.id; existing = true; }
      else { const node = await this.c.chrome.create({ parentId: parent.native, title: f.name }); this.c.engine.guard.expect('created', node.id); native = node.id; internal = null; existing = false; fresh.add(node.id); if (f.excluded) freshExcluded.set(node.id, true); res.foldersCreated++; }
      nativeOf.set(f.key, native); internalOf.set(f.key, internal);
      for (const c of kids.get(f.key) ?? []) await place(c, { native, internal, existing });
    };
    const fallback = roots.find((r) => r.chromeFolderId === '2') ?? roots[0];
    if (!fallback && !dest) throw new AppError('NOT_FOUND', 'Não há pasta de destino.');
    for (const top of kids.get(null) ?? []) {
      const rt = dest ? undefined : rootFor(top);
      if (rt) { nativeOf.set(top.key, rt.chromeFolderId as string); internalOf.set(top.key, rt.id); for (const c of kids.get(top.key) ?? []) await place(c, { native: rt.chromeFolderId as string, internal: rt.id, existing: true }); }
      else { const base = dest ?? (fallback as Folder); await place(top, { native: base.chromeFolderId as string, internal: base.id, existing: true }); }
    }
    // 3) favoritos
    const byFolder = new Map<string, Map<string, Bookmark>>();
    const existingIn = (fid: string) => { let m = byFolder.get(fid); if (!m) { m = new Map(); for (const b of snap.bookmarks.filter((x) => x.folderId === fid)) m.set(normalizeUrl(b.url), b); byFolder.set(fid, m); } return m; };
    const tagIds = (names: string[]) => [...new Set(names.flatMap((n) => { const t = tagByName.get(lc(n)); return t ? [t.id] : []; }))];
    const toCreate: Array<{ native: string; imp: ImportBookmark }> = []; const updates = new Map<string, Bookmark>();
    for (const b of p.bookmarks) {
      if (!keep.has(b.folderKey)) continue;
      const native = nativeOf.get(b.folderKey); if (!native) continue;
      const internal = internalOf.get(b.folderKey);
      const dup = internal ? existingIn(internal).get(normalizeUrl(b.url)) : undefined;
      if (dup && strategy !== 'all') {
        if (strategy === 'skip') { res.skipped++; continue; }
        const cur = updates.get(dup.id) ?? dup;
        if (strategy === 'merge') { updates.set(dup.id, { ...cur, tags: [...new Set([...cur.tags, ...tagIds(b.tags)])], description: cur.description || b.description, notes: cur.notes || b.notes, updatedAt: now }); res.merged++; }
        else { updates.set(dup.id, { ...cur, title: b.title, description: b.description ?? cur.description, notes: b.notes ?? cur.notes, tags: b.tags.length ? tagIds(b.tags) : cur.tags, excluded: b.excluded ?? cur.excluded, updatedAt: now }); res.updated++; }
        continue;
      }
      toCreate.push({ native, imp: b });
    }
    const nativeCreated = new Map<string, ImportBookmark>();
    for (const x of toCreate) { const n = await this.c.chrome.create({ parentId: x.native, title: x.imp.title, url: x.imp.url }); this.c.engine.guard.expect('created', n.id); nativeCreated.set(n.id, x.imp); }
    for (const u of updates.values()) { const before = snap.bookmarks.find((b) => b.id === u.id); if (before?.chromeBookmarkId && before.title !== u.title) { await this.c.chrome.update(before.chromeBookmarkId, { title: u.title }); this.c.engine.guard.expect('changed', before.chromeBookmarkId); } }
    await this.c.engine.reconcileNow();
    // 4) metadados do Fenix em uma única transação
    const after = await this.snapshot();
    const bookmarkByNative = new Map(after.bookmarks.flatMap((b) => (b.chromeBookmarkId ? [[b.chromeBookmarkId, b] as const] : [])));
    await withTx(['bookmarks', 'folders', 'tags'], 'readwrite', async (tx) => {
      for (const t of newTags) await tagsRepo.put(tx, t);
      for (const f of after.folders) if (f.chromeFolderId && freshExcluded.get(f.chromeFolderId)) await foldersRepo.put(tx, { ...f, excluded: true });
      for (const [nid, imp] of nativeCreated) {
        const rec = bookmarkByNative.get(nid); if (!rec) continue;
        await bookmarksRepo.put(tx, { ...rec, tags: tagIds(imp.tags), description: imp.description, notes: imp.notes, excluded: imp.excluded, createdAt: imp.createdAt ?? rec.createdAt, domain: getDomain(rec.url), updatedAt: now });
        res.created++;
      }
      for (const u of updates.values()) { const live = after.bookmarks.find((b) => b.id === u.id); if (live) await bookmarksRepo.put(tx, { ...live, title: u.title, tags: u.tags, description: u.description, notes: u.notes, excluded: u.excluded, updatedAt: now }); }
    });
    void fresh;
    return res;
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
