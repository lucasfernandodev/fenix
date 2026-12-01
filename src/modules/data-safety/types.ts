export type StorageState =
  | 'new-install' | 'healthy' | 'empty-unexpected' | 'missing-with-history' | 'schema-inconsistent'
  | 'newer-schema' | 'migration-failed' | 'quota' | 'unreadable';

/** Tudo que não é instalação nova ou íntegro BLOQUEIA a inicialização até haver decisão explícita. */
export const BLOCKING: ReadonlySet<StorageState> = new Set<StorageState>([
  'empty-unexpected', 'missing-with-history', 'schema-inconsistent', 'newer-schema', 'migration-failed', 'quota', 'unreadable',
]);

export type StorageAction = 'retry' | 'accept-empty';
export interface Counts { bookmarks: number; folders: number; tags: number }

export interface StorageStatus {
  state: StorageState;
  blocking: boolean;
  title: string;
  message: string;
  actions: StorageAction[];
  counts?: Counts;
}

export interface SafetyEvent { at: number; type: 'init' | 'migration' | 'import' | 'backup' | 'persistence' | 'accept' | 'state'; ok: boolean; detail?: string }

/** Metadados guardados FORA do IndexedDB. Não são prova de integridade: servem para detectar inconsistência. */
export interface InitMarker {
  installId: string;
  origin: string;
  dbVersion: number;
  extVersion: string;
  counts: Counts;
  hadData: boolean;
  /** O usuário aceitou continuar com dados vazios / recriar. */
  allowCreate?: boolean;
  lastMigration?: { at: number; from: number; to: number; ok: boolean };
  persistence?: { at: number; granted: boolean | null };
  lastExport?: number;
  events: SafetyEvent[];
  createdAt: number;
  updatedAt: number;
}

export interface DbProbe {
  existed: boolean;
  missingStores: string[];
  missingIndexes: string[];
  counts: Counts;
}
