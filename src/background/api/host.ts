import type { ChangeBus } from '@/core/change-bus';
import type { HistoryApi } from '@/integrations/chrome-history/adapter';
import type { SafetyService } from '@/modules/data-safety/service';
import type { SettingsService } from '@/modules/settings/service';
import type { SyncEngine } from '@/modules/sync/engine';
import type { FolderService } from '@/modules/folders/service';
import type { BookmarkService } from '@/modules/bookmarks/service';
import type { TagService } from '@/modules/tags/service';
import type { TrashService } from '@/modules/trash/service';
import type { ItemsService } from '@/modules/items/service';
import type { SearchService } from '@/modules/search/service';
import type { IoService } from '@/modules/io/service';
import type { ChecksService } from '@/modules/checks/service';
import type { ThumbService } from '@/modules/thumbs/service';
import type { GroupService } from '@/modules/groups/service';
import type { PopupService } from '@/modules/popup/service';
import type { SessionService } from '@/modules/sessions/service';
import type { HomeService } from '@/modules/home/service';
import type { ProcessService } from '@/modules/processes/service';
import type { GroupTabs } from '../group-tabs';

/**
 * O que os módulos da API (`api/<namespace>.ts`) enxergam do Runtime. É uma interface própria (e não o `Runtime`)
 * para o tipo de `Runtime.api` poder ser inferido sem referência circular.
 */
export interface ApiHost {
  readonly bus: ChangeBus;
  readonly safety: SafetyService;
  readonly settings: SettingsService;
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
  readonly home: HomeService;
  readonly processes: ProcessService;
  readonly history: HistoryApi;
  /** Espera a inicialização e recusa se a guarda de dados estiver bloqueando. */
  ready(): Promise<void>;
  boot(force?: boolean): Promise<void>;
  /** Força nova inicialização na próxima chamada (após aceitar o estado ou apagar tudo). */
  invalidateBoot(): void;
}
