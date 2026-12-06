import { APP_VERSION, MESSAGE_TAG } from '@/core/constants';
import { ChangeBus } from '@/core/change-bus';
import { AppError, serializeError, type SerializedError } from '@/core/errors';
import { ChromeBookmarksAdapter, type BookmarksApi } from '@/integrations/chrome-bookmarks/adapter';
import { bookmarksRepo, metaRepo } from '@/database/repositories';
import { SafetyService } from '@/modules/data-safety/service';
import type { MarkerStore } from '@/modules/data-safety/markers';
import { SettingsService } from '@/modules/settings/service';
import { ItemsService, type ItemRef } from '@/modules/items/service';
import { IoService, type ImportOptions } from '@/modules/io/service';
import { HomeService } from '@/modules/home/service';
import { ChromeTopSitesAdapter } from '@/integrations/chrome-topsites/adapter';
import { SearchService } from '@/modules/search/service';
import { ChromeHistoryAdapter, mergeHistory, type HistoryApi } from '@/integrations/chrome-history/adapter';
import { FolderService } from '@/modules/folders/service';
import { BookmarkService, type BookmarkInput, type BookmarkPatch } from '@/modules/bookmarks/service';
import { TagService } from '@/modules/tags/service';
import { TrashService } from '@/modules/trash/service';
import { SyncEngine, type NativeEventKind } from '@/modules/sync/engine';
import { deleteDatabase, withTx } from '@/database/db';
import { ChecksService } from '@/modules/checks/service';
import type { Criterion, GroupSort, CompareMode } from '@/modules/checks/duplicates';
import { browserFetcher, hasHostAccess } from '@/integrations/http/fetcher';
import { browserEncoder, type Encoder } from '@/integrations/image/encode';
import { browserCapturer, type Capturer } from '@/integrations/image/capture';
import { ThumbService, type ManualSpec, type Redo, type ThumbMode } from '@/modules/thumbs/service';
import { GroupService } from '@/modules/groups/service';
import { PopupService, type PageInfo } from '@/modules/popup/service';
import { SessionService, type SessionFlag } from '@/modules/sessions/service';
import { chromeTabsPort, type TabsPort } from '@/integrations/chrome-tabs/port';
import { GroupTabs, type KeyValue, type MenusPort } from './group-tabs';
import { NewTabReuser } from './new-tab';
import type { Fetcher } from '@/modules/checks/links';

export interface RuntimeDeps {
  bookmarks: BookmarksApi;
  markers: MarkerStore;
  origin?: string;
  manifestPermissions?: string[];
  grantedPermissions?: () => Promise<string[]>;
  now?: () => number;
  /** Atraso para agrupar eventos do Chrome (testes usam 0). */
  debounceMs?: number;
  /** Requisições de verificação de links (testes injetam um falso). */
  fetcher?: Fetcher;
  hasHostAccess?: () => Promise<boolean>;
  encoder?: Encoder;
  capturer?: Capturer;
  tabs?: TabsPort;
  sessionFlag?: SessionFlag;
  store?: KeyValue;
  menus?: MenusPort;
}

export type RpcResult = { ok: true; value: unknown } | { ok: false; error: SerializedError };

/** Liga as peças e expõe a fachada `api.<namespace>.<método>`. O worker é efêmero: nada importante só em memória. */
export class Runtime {
  readonly bus = new ChangeBus();
  readonly safety: SafetyService;
  readonly settings = new SettingsService(this.bus);
  readonly engine: SyncEngine;
  readonly folders: FolderService;
  readonly bookmarks: BookmarkService;
  readonly tags: TagService;
  readonly trash: TrashService;
  readonly items: ItemsService;
  readonly search: SearchService;
  readonly io: IoService;
  readonly checks: ChecksService;
  readonly thumbs: ThumbService;
  readonly groups: GroupService;
  readonly popup: PopupService;
  readonly sessions: SessionService;
  readonly groupTabs: GroupTabs;
  readonly newTab: NewTabReuser;
  readonly home = new HomeService(new ChromeTopSitesAdapter());
  private history: HistoryApi = new ChromeHistoryAdapter();
  private booting: Promise<void> | null = null;

  constructor(private deps: RuntimeDeps) {
    const now = deps.now ?? Date.now;
    this.safety = new SafetyService({ markers: deps.markers, version: APP_VERSION, origin: deps.origin, now, manifestPermissions: deps.manifestPermissions, grantedPermissions: deps.grantedPermissions });
    const chrome = new ChromeBookmarksAdapter(deps.bookmarks);
    this.engine = new SyncEngine({
      chrome, bus: this.bus, meta: metaRepo, now, debounceMs: deps.debounceMs,
      settings: () => this.settings.get(),
      ready: async () => { await this.boot(); return !this.safety.blocked; },
    });
    const ctx = { engine: this.engine, chrome, bus: this.bus, settings: () => this.settings.get(), now };
    this.folders = new FolderService(ctx);
    this.bookmarks = new BookmarkService(ctx);
    this.items = new ItemsService(ctx);
    this.search = new SearchService(this.bus, now);
    this.tags = new TagService(ctx);
    this.trash = new TrashService(ctx);
    this.checks = new ChecksService({ ctx, ensureSystemTags: () => this.tags.ensureSystem(), hasHostAccess: deps.hasHostAccess ?? hasHostAccess, fetcher: deps.fetcher ?? browserFetcher, removeBookmarks: (ids) => this.bookmarks.delete(ids), updateBookmark: (id, p) => this.bookmarks.update(id, p) });
    this.thumbs = new ThumbService({ ctx, fetcher: deps.fetcher ?? browserFetcher, encoder: deps.encoder ?? browserEncoder, capturer: deps.capturer ?? browserCapturer, hasHostAccess: deps.hasHostAccess ?? hasHostAccess });
    this.groups = new GroupService(ctx);
    const tabs = deps.tabs ?? chromeTabsPort; const mem = new Map<string, unknown>(); let flagged = false;
    this.popup = new PopupService(this.bookmarks);
    this.sessions = new SessionService(ctx, tabs, deps.sessionFlag ?? { get: async () => flagged, set: async () => { flagged = true; } });
    this.groupTabs = new GroupTabs({ tabs, store: deps.store ?? { get: async <T>(k: string) => mem.get(k) as T | undefined, set: async (k, v) => { mem.set(k, v); } }, menus: deps.menus ?? { removeAll: async () => undefined, create: () => undefined, update: async () => undefined }, groups: this.groups });
    this.newTab = new NewTabReuser({ tabs, enabled: async () => { await this.ready(); return (await this.settings.get()).general.reuseNewTab; } });
    this.io = new IoService({ removeFolder: (id) => this.folders.delete(id), removeBookmarks: (ids) => this.bookmarks.delete(ids), ctx, settings: this.settings, noteExport: () => this.safety.noteExport() });
  }

  /** Eventos do Chrome (registrados de forma síncrona pelo service worker). */
  onNativeEvent(kind: NativeEventKind, id: string): void { this.engine.onNativeEvent(kind, id); }

  /** Inicialização segura: decide o estado do armazenamento ANTES de qualquer escrita. */
  boot(force = false): Promise<void> {
    if (force) this.booting = null;
    this.booting ??= (async () => {
      const st = await this.safety.preflight();
      if (st.blocking) return;
      if (!(await metaRepo.get<boolean>('initialImportDone'))) {
        await this.engine.reconcileNow(); // a leitura inicial é a própria reconciliação (uma só implementação)
        await metaRepo.put('initialImportDone', true);
      } else {
        await this.engine.recover();
      }
      await this.safety.afterBoot();
      await this.migrate011();
      this.bus.emit('bookmark', 'folder');
    })().catch((e) => { this.booting = null; throw e; });
    return this.booting;
  }

  /**
   * Só na PRIMEIRA instalação: padrões que não valem para quem atualiza (o Gerenciar abre em miniaturas).
   * Atualizações nunca passam por aqui, então a visualização escolhida pelo usuário é respeitada. Roda no máximo uma vez.
   */
  async applyFirstInstallDefaults(): Promise<void> {
    await this.boot();
    if (await metaRepo.get<boolean>('firstInstallDefaults')) return;
    await metaRepo.put('firstInstallDefaults', true);
    await this.settings.update({ manager: { viewMode: 'thumbs' } });
  }

  /** 0.11.0: tags do sistema sempre presentes (`assets` → `resources`) e `status` em todo favorito. Idempotente. */
  private async migrate011(): Promise<void> {
    await this.tags.ensureSystem();
    if (await metaRepo.get<boolean>('migrated.0.11.0')) return;
    const missing = (await bookmarksRepo.all()).filter((b) => !b.status);
    for (let i = 0; i < missing.length; i += 500) await withTx(['bookmarks'], 'readwrite', async (tx) => { for (const b of missing.slice(i, i + 500)) await bookmarksRepo.put(tx, b); }); // o repositório completa o `status`
    await metaRepo.put('migrated.0.11.0', true);
  }

  private guard(): void {
    if (this.safety.blocked) {
      const s = this.safety.status();
      throw new AppError('DATA_GUARD', s.message, { title: s.title, actions: s.actions, state: s.state });
    }
  }
  private async ready(): Promise<void> { await this.boot(); this.guard(); }

  /** Rotina periódica (alarme): reconcilia com o Chrome e esvazia a lixeira vencida. */
  async maintenance(): Promise<void> {
    await this.ready();
    await this.engine.reconcile();
    await this.trash.autoPurge();
    await this.io.autoBackupIfDue().catch(() => undefined); // um backup falho nunca derruba a rotina
    await this.safety.touch();
  }

  readonly api = {
    app: { status: async () => ({ version: APP_VERSION }) },
    safety: {
      status: async () => { await this.boot(); return this.safety.refresh(); },
      retry: async () => { await this.boot(true); return this.safety.status(); },
      accept: async (word: string) => { await this.boot(); const s = await this.safety.accept(word); this.booting = null; await this.boot(); return s; },
      diagnostics: async () => { await this.boot(); return this.safety.diagnostics(); },
      verifyIntegrity: async () => { await this.boot(); return this.safety.verifyIntegrity(); },
      notePersistence: async (granted: boolean | null) => { await this.boot(); await this.safety.notePersistence(granted); },
    },
    settings: {
      get: async () => { await this.ready(); return this.settings.get(); },
      update: async (patch: unknown) => { await this.ready(); return this.settings.update(patch); },
    },
    sync: { now: async () => { await this.ready(); return this.engine.reconcile(); } },
    folders: {
      tree: async () => { await this.ready(); return this.folders.tree(); },
      create: async (name: string, parentId: string, excluded?: boolean) => { await this.ready(); return this.folders.create(name, parentId, excluded === true); },
      rename: async (id: string, name: string) => { await this.ready(); return this.folders.rename(id, name); },
      move: async (id: string, parentId: string, index?: number) => { await this.ready(); return this.folders.move(id, parentId, index); },
      delete: async (id: string) => { await this.ready(); return this.folders.delete(id); },
      setExcluded: async (id: string, value: boolean) => { await this.ready(); return this.folders.setExcluded(id, value === true); },
    },
    bookmarks: {
      get: async (id: string) => { await this.ready(); return this.bookmarks.get(id); },
      inFolder: async (folderId: string) => { await this.ready(); return this.bookmarks.inFolder(String(folderId)); },
      count: async () => { await this.ready(); return this.bookmarks.count(); },
      find: async (filter: { tagId?: string; query?: string; limit?: number }) => {
        await this.ready();
        const f = filter ?? {};
        if (typeof f.query === 'string' && f.query.trim() && !f.tagId) { const st = await this.settings.get(); return (await this.search.run(f.query, f.limit ?? st.search.maxResults)).items; }
        return this.bookmarks.find(f);
      },
      related: async (id: string) => { await this.ready(); const st = await this.settings.get(); return this.search.related(String(id), { criteria: st.related.criteria as Array<'domain' | 'sharedTags'> }); },
      create: async (input: BookmarkInput) => { await this.ready(); return this.bookmarks.create(input); },
      update: async (id: string, patch: BookmarkPatch) => { await this.ready(); return this.bookmarks.update(id, patch); },
      move: async (ids: string[], folderId: string, index?: number) => { await this.ready(); return this.bookmarks.move(ids, folderId, index); },
      delete: async (ids: string[]) => { await this.ready(); return this.bookmarks.delete(ids); },
    },
    home: {
      carousels: async () => { await this.ready(); return this.home.carousels(await this.settings.get()); },
      topSites: async () => { await this.ready(); return this.home.topSites(await this.settings.get()); },
      background: async () => { await this.ready(); return this.home.background(); },
      setBackground: async (dataUrl: string) => { await this.ready(); await this.home.setBackground(dataUrl); const st = await this.settings.get(); await this.settings.update({ homepage: { background: true, backgroundVersion: Math.min(st.homepage.backgroundVersion + 1, 1_000_000) } }); },
      clearBackground: async () => { await this.ready(); await this.home.clearBackground(); await this.settings.update({ homepage: { background: false } }); },
    },
    search: {
      run: async (text: string) => { await this.ready(); const st = await this.settings.get(); return this.search.run(String(text ?? ''), st.search.maxResults); },
      recent: async () => { await this.ready(); return this.search.recent(); },
      addRecent: async (text: string) => { await this.ready(); const st = await this.settings.get(); return st.search.saveRecent ? this.search.addRecent(text) : this.search.recent(); },
      removeRecent: async (text: string) => { await this.ready(); return this.search.removeRecent(String(text)); },
      clearRecent: async () => { await this.ready(); await this.search.clearRecent(); },
    },
    history: {
      /** `granted:false` quando falta a permissão opcional: a interface pede (com clique) e repete. */
      search: async (text: string) => {
        await this.ready();
        const st = await this.settings.get();
        const q = String(text ?? '').trim().slice(0, 200);
        if (!st.search.history) return { enabled: false, granted: false, items: [] };
        if (!(await this.history.has())) return { enabled: true, granted: false, items: [] };
        if (!q) return { enabled: true, granted: true, items: [] };
        return { enabled: true, granted: true, items: mergeHistory(await this.history.search(q, 400), st.search.historySort, q, 50) };
      },
    },
    items: {
      move: async (items: ItemRef[], folderId: string, index?: number) => { await this.ready(); return this.items.move(items, String(folderId), index); },
      restore: async (moved: Array<ItemRef & { from: { folderId: string; position: number } }>) => { await this.ready(); return this.items.restore(moved); },
      copy: async (items: ItemRef[], folderId: string, index?: number) => { await this.ready(); return this.items.copy(items, String(folderId), index); },
    },
    tags: {
      list: async () => { await this.ready(); return this.tags.list(); },
      create: async (name: string, color?: string, description?: string) => { await this.ready(); return this.tags.create(name, color, description); },
      update: async (id: string, patch: { name?: string; color?: string; description?: string }) => { await this.ready(); return this.tags.update(id, patch); },
      delete: async (id: string) => { await this.ready(); return this.tags.delete(id); },
      bookmarksOf: async (id: string) => { await this.ready(); return this.tags.bookmarksOf(String(id)); },
      apply: async (bookmarkIds: string[], add: string[], remove?: string[]) => { await this.ready(); return this.tags.apply(bookmarkIds, add, remove); },
    },
    trash: {
      list: async () => { await this.ready(); return this.trash.list(); },
      count: async () => { await this.ready(); return this.trash.count(); },
      restore: async (id: string, targetFolderId?: string) => { await this.ready(); return this.trash.restore(id, targetFolderId); },
      purge: async (ids: string[]) => { await this.ready(); return this.trash.purge(ids); },
      empty: async () => { await this.ready(); return this.trash.empty(); },
    },
    io: {
      exportBackup: async () => { await this.ready(); return this.io.exportBackup(); },
      exportSettings: async () => { await this.ready(); return this.io.exportSettings(); },
      exportHtml: async (only?: string[]) => { await this.ready(); return this.io.exportHtml(only); },
      inspect: async (text: string) => { await this.ready(); return this.io.inspect(text); },
      importBookmarks: async (text: string, o: ImportOptions) => { await this.ready(); return this.io.importBookmarks(text, o ?? {}); },
      applySettings: async (text: string, o: ImportOptions) => { await this.ready(); return this.io.applySettings(text, o ?? {}); },
      lastImport: async () => { await this.ready(); return this.io.lastImport(); },
      undoImport: async () => { await this.ready(); return this.io.undoImport(); },
      listBackups: async () => { await this.ready(); return this.io.backups.list(); },
      createBackup: async () => { await this.ready(); return this.io.createBackup('manual'); },
      verifyBackup: async (id: string) => { await this.ready(); return this.io.backups.verify(id); },
      downloadBackup: async (id: string) => { await this.ready(); await this.safety.noteExport(); return { filename: `fenix-backup-${String(id).slice(0, 8)}.json`, text: await this.io.backups.text(id) }; },
      restoreBackup: async (id: string, o: ImportOptions) => { await this.ready(); return this.io.restoreBackup(id, o ?? {}); },
      removeBackup: async (id: string) => { await this.ready(); await this.io.backups.remove(id); this.bus.emit('backup'); },
    },
    thumbs: {
      images: async (urls: string[]) => { await this.ready(); return this.thumbs.images(urls.map(String).slice(0, 500)); },
      folderPreviews: async (ids: string[]) => { await this.ready(); return this.thumbs.folderPreviews(ids.map(String).slice(0, 80)); },
      status: async (urls: string[]) => { await this.ready(); return this.thumbs.status(urls.map(String).slice(0, 500)); },
      usage: async () => { await this.ready(); return this.thumbs.usage(); },
      jobStatus: async () => { await this.ready(); return this.thumbs.jobStatus(); },
      plan: async (t: { urls?: string[]; folderId?: string; subfolders?: boolean }) => { await this.ready(); return this.thumbs.plan({ urls: Array.isArray(t.urls) ? t.urls.map(String).slice(0, 5000) : undefined, folderId: t.folderId === undefined ? undefined : String(t.folderId), subfolders: t.subfolders === true }); },
      start: async (o: { urls?: string[]; folderId?: string; subfolders?: boolean; mode: ThumbMode; redo: Redo; skipBrokenRedirect?: boolean; skipDuplicates?: boolean }) => { await this.ready(); return this.thumbs.start({ ...o, urls: Array.isArray(o.urls) ? o.urls.map(String).slice(0, 5000) : undefined, folderId: o.folderId === undefined ? undefined : String(o.folderId), subfolders: o.subfolders === true, skipBrokenRedirect: o.skipBrokenRedirect === true, skipDuplicates: o.skipDuplicates !== false }); },
      cancel: async () => { await this.ready(); this.thumbs.cancel(); },
      setManual: async (url: string, spec: ManualSpec) => { await this.ready(); return this.thumbs.setManual(String(url), spec); },
      remove: async (scope: Parameters<ThumbService['remove']>[0]) => { await this.ready(); return this.thumbs.remove(scope); },
      lastResponse: async (url: string) => { await this.ready(); return this.thumbs.lastResponse(String(url)); },
    },
    popup: {
      suggest: async (url: string) => { await this.ready(); return this.popup.suggest(String(url)); },
      domainBookmarks: async (domain: string) => { await this.ready(); return this.popup.domainBookmarks(String(domain)); },
      merge: async (targetId: string, page: PageInfo) => { await this.ready(); return this.popup.merge(String(targetId), page); },
    },
    sessions: {
      list: async () => { await this.ready(); return this.sessions.list(); },
      get: async (id: string) => { await this.ready(); return this.sessions.get(String(id)); },
      remove: async (id: string) => { await this.ready(); return this.sessions.remove(String(id)); },
      saveNow: async () => { await this.ready(); return this.sessions.saveNow(); },
      snapshot: async () => { await this.ready(); return this.sessions.snapshot(); },
      offer: async () => { await this.ready(); return this.sessions.offer(); },
      dismiss: async (id: string) => { await this.ready(); return this.sessions.dismiss(String(id)); },
      open: async (id: string, o?: { indexes?: number[]; skipOpen?: boolean; lazy?: boolean }) => { await this.ready(); return this.sessions.open(String(id), o ?? {}); },
    },
    groups: {
      open: async (id: string, itemIds?: string[]) => { await this.ready(); return this.groupTabs.open(String(id), itemIds); },
      updateItem: async (id: string, itemId: string, url: string, title?: string) => { await this.ready(); return this.groups.updateItem(id, itemId, url, title); },
      list: async () => { await this.ready(); return this.groups.list(); },
      create: async (name: string, color: string) => { await this.ready(); return this.groups.create(name, color); },
      update: async (id: string, patch: { name?: string; color?: string }) => { await this.ready(); return this.groups.update(id, patch); },
      duplicate: async (id: string) => { await this.ready(); return this.groups.duplicate(id); },
      remove: async (id: string) => { await this.ready(); return this.groups.remove(id); },
      addItems: async (id: string, items: Array<{ url: string; title?: string }>) => { await this.ready(); return this.groups.addItems(id, items); },
      removeItems: async (id: string, itemIds: string[]) => { await this.ready(); return this.groups.removeItems(id, itemIds); },
    },
    checks: {
      duplicates: async (criterion: Criterion, sort?: GroupSort, threshold?: number) => { await this.ready(); return this.checks.duplicates(criterion, sort, threshold); },
      keepOne: async (keepId: string, removeIds: string[], merge: boolean) => { await this.ready(); return this.checks.keepOne(keepId, removeIds, merge === true); },
      compare: async (a: string, b: string, mode: CompareMode, subfolders: boolean) => { await this.ready(); return this.checks.compare(String(a), String(b), mode, subfolders === true); },
      setExcludedMany: async (ids: string[], value: boolean) => { await this.ready(); return this.checks.setExcludedMany(ids, value === true); },
      classifyStart: async (o?: { skipBroken?: boolean; skipBlocked?: boolean; skipRedirected?: boolean }) => { await this.ready(); return this.checks.classifyStart({ skipBroken: o?.skipBroken === undefined ? undefined : o.skipBroken === true, skipBlocked: o?.skipBlocked === undefined ? undefined : o.skipBlocked === true, skipRedirected: o?.skipRedirected === undefined ? undefined : o.skipRedirected === true }); },
      classifyStatus: async () => { await this.ready(); return this.checks.classifyStatus(); },
      classifyCancel: async () => { await this.ready(); this.checks.classifyCancel(); },
      resourceList: async () => { await this.ready(); return this.checks.resourceList(); },
      removeResourceTag: async (ids: string[]) => { await this.ready(); return this.checks.removeResourceTag(ids); },
      linkResults: async () => { await this.ready(); return this.checks.results(); },
      linkReport: async () => { await this.ready(); return this.checks.linkReport(); },
      linkStatus: async () => { await this.ready(); return this.checks.status(); },
      linkStart: async (ids?: string[], skipExcluded?: boolean) => { await this.ready(); return this.checks.start({ ids, skipExcluded }); },
      linkCancel: async () => { await this.ready(); this.checks.cancel(); },
      linkAction: async (action: 'useFinalUrl' | 'ignore' | 'unignore' | 'forget', ids: string[]) => { await this.ready(); return this.checks.linkAction(action, ids); },
    },
    data: {
      /** Apaga TUDO. A interface exige digitar APAGAR; a guarda é avisada antes. */
      clear: async (word: string) => {
        await this.ready();
        if (word !== 'APAGAR') throw new AppError('INVALID', 'Digite APAGAR para confirmar.');
        await this.safety.acknowledgeReset();
        await deleteDatabase();
        this.settings.invalidate();
        this.booting = null;
        await this.boot();
        this.bus.emit('bookmark', 'folder', 'tag', 'settings', 'trash');
        return true;
      },
    },
  };

  /** Despacha uma chamada RPC já validada pelo listener. */
  async handle(msg: { method: string; args?: unknown[] }): Promise<RpcResult> {
    try {
      const parts = String(msg.method).split('.');
      const [ns, fn] = parts;
      if (parts.length !== 2) throw new AppError('UNKNOWN_METHOD', `Método inválido: ${msg.method}`);
      if (!/^[a-z][A-Za-z0-9]*$/.test(ns ?? '') || !/^[a-z][A-Za-z0-9]*$/.test(fn ?? '')) throw new AppError('UNKNOWN_METHOD', `Método inválido: ${msg.method}`);
      const group = (this.api as Record<string, Record<string, unknown>>)[ns];
      const method = group && Object.prototype.hasOwnProperty.call(group, fn) ? group[fn] : undefined;
      if (typeof method !== 'function') throw new AppError('UNKNOWN_METHOD', `Método desconhecido: ${msg.method}`);
      return { ok: true, value: await (method as (...a: unknown[]) => unknown)(...(Array.isArray(msg.args) ? msg.args : [])) };
    } catch (e) {
      // Banco recusado no meio da vida do worker: reavalia o estado e responde com a guarda, sem criar nada.
      if (e instanceof AppError && e.code === 'STORAGE' && (e.details as { reason?: string } | undefined)?.reason === 'create-refused') {
        try { await this.safety.refresh(); this.guard(); } catch (g) { return { ok: false, error: serializeError(g) }; }
      }
      return { ok: false, error: serializeError(e) };
    }
  }
}

export { MESSAGE_TAG };
