/** Resultado mais recente da verificação de links. `not verify` = nunca analisado, ignorado na última verificação ou sem conclusão (ex.: o site bloqueou a verificação). */
export type LinkStatus = 'working' | 'broken' | 'redirect' | 'not verify';
export const LINK_STATUSES: readonly LinkStatus[] = ['working', 'broken', 'redirect', 'not verify'];

export interface Bookmark {
  id: string;
  chromeBookmarkId?: string;
  title: string;
  url: string;
  domain: string;
  folderId: string;
  tags: string[];
  description?: string;
  notes?: string;
  createdAt: number;
  updatedAt: number;
  lastVisitedAt?: number;
  favicon?: string;
  position: number;
  /** "Não verificar automaticamente": nenhum job automático (links, miniaturas em lote…) toca neste favorito. */
  excluded?: boolean;
  /** Atualizado só pela verificação de links; todo favorito tem um valor (padrão `not verify`). */
  status?: LinkStatus;
  metadata: Record<string, unknown>;
}

export interface Folder {
  id: string;
  chromeFolderId?: string;
  name: string;
  parentId: string | null;
  position: number;
  /** Vale para todos os descendentes. */
  excluded?: boolean;
  createdAt: number;
  updatedAt: number;
  metadata: Record<string, unknown>;
}

export interface Tag {
  id: string;
  name: string;
  color: string;
  description?: string;
  /** Tags de sistema são somente leitura. */
  system?: 'resources';
  createdAt: number;
  updatedAt: number;
}

/** `bookmarkCount` = só desta pasta; `totalCount` = com todas as subpastas. */
export interface FolderNode extends Folder { bookmarkCount: number; totalCount: number; children: FolderNode[] }

export interface TrashTree { folder: Folder; bookmarks: Bookmark[]; children: TrashTree[] }

/** Item da lixeira. `keep` = nunca é esvaziado sozinho (política "manter" para exclusões feitas no Chrome). */
export interface TrashEntry {
  id: string;
  kind: 'bookmark' | 'folder';
  label: string;
  deletedAt: number;
  source: 'extension' | 'chrome';
  keep?: boolean;
  /** Pasta (id interno) e caminho de onde saiu, para restaurar e para "Detalhes". */
  origin: { folderId: string | null; path: string[] };
  bookmark?: Bookmark;
  tree?: TrashTree;
}

export type ItemRef = { kind: 'bookmark' | 'folder'; id: string };

/** Backup automático/manual guardado no banco. `text` é o JSON completo (esquema do backup). */
export interface BackupRow {
  id: string;
  createdAt: number;
  reason: 'auto' | 'manual' | 'pre-import';
  counts: { folders: number; bookmarks: number; tags: number };
  size: number;
  checksum: string;
  text: string;
}
export type BackupInfo = Omit<BackupRow, 'text'>;

export type ThumbSource = 'og' | 'capture' | 'manual' | 'youtube';
/** Referência leve (sem o blob). `key` = URL normalizada, compartilhada entre favoritos e itens de grupo. */
export interface ThumbRef { key: string; status: 'ok' | 'fallback' | 'failed'; source?: ThumbSource; sourceUrl?: string; reason?: string; bytes: number; width?: number; height?: number; createdAt: number; attempts: string[] }
export interface ThumbBlob { key: string; data: ArrayBuffer; mime: string }
export interface GroupItem { id: string; url: string; title: string; addedAt: number }
export interface Group { id: string; name: string; color: string; items: GroupItem[]; createdAt: number; updatedAt: number }
