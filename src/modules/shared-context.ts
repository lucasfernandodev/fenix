import type { ChangeBus } from '@/core/change-bus';
import type { ChromeBookmarksAdapter } from '@/integrations/chrome-bookmarks/adapter';
import type { SyncEngine } from '@/modules/sync/engine';
import type { Settings } from '@/modules/settings/registry';

/** O que todo serviço de escrita recebe. Serviços nunca criam estas peças: quem liga tudo é o Runtime. */
export interface Ctx {
  engine: SyncEngine;
  chrome: ChromeBookmarksAdapter;
  bus: ChangeBus;
  settings: () => Promise<Settings>;
  now: () => number;
}
