import { APP_VERSION, MESSAGE_TAG } from '@/core/constants';
import { ChangeBus } from '@/core/change-bus';
import { AppError, serializeError, type SerializedError } from '@/core/errors';
import { ChromeBookmarksAdapter, type BookmarksApi } from '@/integrations/chrome-bookmarks/adapter';
import { bookmarksRepo, metaRepo } from '@/database/repositories';
import { SafetyService } from '@/modules/data-safety/service';
import type { MarkerStore } from '@/modules/data-safety/markers';
import { SettingsService } from '@/modules/settings/service';
import { ItemsService } from '@/modules/items/service';
import { IoService } from '@/modules/io/service';
import { HomeService } from '@/modules/home/service';
import { ProcessService } from '@/modules/processes/service';
import { ChromeTopSitesAdapter } from '@/integrations/chrome-topsites/adapter';
import { SearchService } from '@/modules/search/service';
import { ChromeHistoryAdapter, type HistoryApi } from '@/integrations/chrome-history/adapter';
import { FolderService } from '@/modules/folders/service';
import { BookmarkService } from '@/modules/bookmarks/service';
import { TagService } from '@/modules/tags/service';
import { TrashService } from '@/modules/trash/service';
import { SyncEngine, type NativeEventKind } from '@/modules/sync/engine';
import { withTx } from '@/database/db';
import { ChecksService } from '@/modules/checks/service';
import { browserFetcher, hasHostAccess } from '@/integrations/http/fetcher';
import { browserEncoder, type Encoder } from '@/integrations/image/encode';
import { browserCapturer, type Capturer } from '@/integrations/image/capture';
import { ThumbService } from '@/modules/thumbs/service';
import { GroupService } from '@/modules/groups/service';
import { PopupService } from '@/modules/popup/service';
import { SessionService, type SessionFlag } from '@/modules/sessions/service';
import { chromeTabsPort, type TabsPort } from '@/integrations/chrome-tabs/port';
import { GroupTabs, type KeyValue, type MenusPort } from './group-tabs';
import { NewTabReuser } from './new-tab';
import { buildApi } from './api';
import type { ApiHost } from './api/host';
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
export class Runtime implements ApiHost {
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
  readonly processes: ProcessService;
  readonly home = new HomeService(new ChromeTopSitesAdapter());
  readonly history: HistoryApi = new ChromeHistoryAdapter();
  private booting: Promise<void> | null = null;
  invalidateBoot(): void { this.booting = null; }

  constructor(deps: RuntimeDeps) {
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
    this.items = new ItemsService(ctx, { folders: this.folders, bookmarks: this.bookmarks });
    this.search = new SearchService(this.bus, now);
    this.tags = new TagService(ctx);
    this.trash = new TrashService(ctx);
    this.checks = new ChecksService({ ctx, ensureSystemTags: () => this.tags.ensureSystem(), hasHostAccess: deps.hasHostAccess ?? hasHostAccess, fetcher: deps.fetcher ?? browserFetcher, removeBookmarks: (ids) => this.bookmarks.delete(ids), updateBookmark: (id, p) => this.bookmarks.update(id, p) });
    this.thumbs = new ThumbService({ ctx, fetcher: deps.fetcher ?? browserFetcher, encoder: deps.encoder ?? browserEncoder, capturer: deps.capturer ?? browserCapturer, hasHostAccess: deps.hasHostAccess ?? hasHostAccess });
    this.processes = new ProcessService({ settings: ctx.settings, now, kv: metaRepo, sources: {
      thumbs: { status: () => this.thumbs.jobStatus(), cancel: () => this.thumbs.cancel() },
      links: { status: () => this.checks.status(), cancel: () => this.checks.cancel() },
      classifier: { status: () => this.checks.classifyStatus(), cancel: () => this.checks.classifyCancel() },
    } });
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
      await this.processes.sync().catch(() => undefined); // processos que o navegador matou no meio vão para o registro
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
  async ready(): Promise<void> { await this.boot(); this.guard(); }

  /** Rotina periódica (alarme): reconcilia com o Chrome e esvazia a lixeira vencida. */
  async maintenance(): Promise<void> {
    await this.ready();
    await this.engine.reconcile();
    await this.trash.autoPurge();
    await this.io.autoBackupIfDue().catch(() => undefined); // um backup falho nunca derruba a rotina
    await this.safety.touch();
  }

  readonly api = buildApi(this);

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
