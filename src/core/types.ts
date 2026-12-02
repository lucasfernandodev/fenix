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
  system?: 'assets';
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
