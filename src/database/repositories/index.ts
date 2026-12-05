import { req, withTx } from '../db';
import { LINK_STATUSES } from '@/core/types';
import type { BackupRow, Bookmark, Folder, Group, Tag, ThumbBlob, ThumbRef, TrashEntry } from '@/core/types';

/** Repositório genérico por store. Componentes nunca chegam aqui: só serviços. */
export class Repo<T extends object> {
  constructor(private store: string) {}
  get(id: string, tx?: IDBTransaction): Promise<T | undefined> {
    return tx ? req(tx.objectStore(this.store).get(id)) : withTx([this.store], 'readonly', (t) => req(t.objectStore(this.store).get(id)));
  }
  all(tx?: IDBTransaction): Promise<T[]> {
    return tx ? req(tx.objectStore(this.store).getAll()) : withTx([this.store], 'readonly', (t) => req(t.objectStore(this.store).getAll()));
  }
  count(): Promise<number> { return withTx([this.store], 'readonly', (t) => req(t.objectStore(this.store).count())); }
  byIndex(index: string, value: IDBValidKey, tx?: IDBTransaction): Promise<T[]> {
    if (tx) return req(tx.objectStore(this.store).index(index).getAll(value));
    return withTx([this.store], 'readonly', (t) => req(t.objectStore(this.store).index(index).getAll(value)));
  }
  /** Lê todos os registros projetando só o necessário (não carrega campos grandes na memória). */
  projectAll<R>(fn: (v: T) => R): Promise<R[]> {
    return withTx([this.store], 'readonly', (t) => new Promise<R[]>((resolve, reject) => {
      const out: R[] = []; const c = t.objectStore(this.store).openCursor();
      c.onsuccess = () => { const cur = c.result; if (cur) { out.push(fn(cur.value as T)); cur.continue(); } else resolve(out); };
      c.onerror = () => reject(c.error);
    }));
  }
  put(tx: IDBTransaction, v: T): Promise<unknown> { return req(tx.objectStore(this.store).put(v)); }
  delete(tx: IDBTransaction, id: string): Promise<unknown> { return req(tx.objectStore(this.store).delete(id)); }
  clear(tx: IDBTransaction): Promise<unknown> { return req(tx.objectStore(this.store).clear()); }
}

/** Todo favorito gravado tem `status` (padrão `not verify`): vale para criação, sincronização, importação e restauração. */
class BookmarkRepo extends Repo<Bookmark> {
  constructor() { super('bookmarks'); }
  override put(tx: IDBTransaction, v: Bookmark): Promise<unknown> { return super.put(tx, v.status && LINK_STATUSES.includes(v.status) ? v : { ...v, status: 'not verify' }); }
}
export const bookmarksRepo = new BookmarkRepo();
export const foldersRepo = new Repo<Folder>('folders');
export const tagsRepo = new Repo<Tag>('tags');
export const trashRepo = new Repo<TrashEntry>('trash');
export const thumbRefsRepo = new Repo<ThumbRef>('thumbRefs');
export const thumbBlobsRepo = new Repo<ThumbBlob>('thumbBlobs');
export const groupsRepo = new Repo<Group>('groups');
export const backupsRepo = new Repo<BackupRow>('backups');

/** Chave-valor (settings e meta). */
export class KvRepo {
  constructor(private store: 'settings' | 'meta') {}
  async get<V = unknown>(key: string): Promise<V | undefined> {
    const row = await withTx([this.store], 'readonly', (t) => req(t.objectStore(this.store).get(key)));
    return (row as { value: V } | undefined)?.value;
  }
  set(tx: IDBTransaction, key: string, value: unknown): Promise<unknown> { return req(tx.objectStore(this.store).put({ key, value })); }
  async put(key: string, value: unknown): Promise<void> { await withTx([this.store], 'readwrite', (t) => this.set(t, key, value)); }
}
export const settingsRepo = new KvRepo('settings');
export const metaRepo = new KvRepo('meta');
