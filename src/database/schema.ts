/** Stores e índices esperados (a verificação de integridade confere exatamente isto). */
export interface StoreSpec { keyPath: string; indexes: Array<{ name: string; keyPath: string; multiEntry?: boolean; unique?: boolean }> }

export const STORES: Record<string, StoreSpec> = {
  bookmarks: { keyPath: 'id', indexes: [
    { name: 'url', keyPath: 'url' }, { name: 'domain', keyPath: 'domain' }, { name: 'folderId', keyPath: 'folderId' },
    { name: 'tags', keyPath: 'tags', multiEntry: true }, { name: 'chromeBookmarkId', keyPath: 'chromeBookmarkId' },
  ] },
  folders: { keyPath: 'id', indexes: [{ name: 'parentId', keyPath: 'parentId' }, { name: 'chromeFolderId', keyPath: 'chromeFolderId' }] },
  tags: { keyPath: 'id', indexes: [{ name: 'name', keyPath: 'name' }] },
  trash: { keyPath: 'id', indexes: [{ name: 'deletedAt', keyPath: 'deletedAt' }] },
  backups: { keyPath: 'id', indexes: [{ name: 'createdAt', keyPath: 'createdAt' }] },
  thumbRefs: { keyPath: 'key', indexes: [] },
  thumbBlobs: { keyPath: 'key', indexes: [] },
  groups: { keyPath: 'id', indexes: [] },
  settings: { keyPath: 'key', indexes: [] },
  meta: { keyPath: 'key', indexes: [] },
};
