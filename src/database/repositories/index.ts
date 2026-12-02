import { req, withTx } from '../db';
import type { Bookmark, Folder, Tag, TrashEntry } from '@/core/types';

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
  put(tx: IDBTransaction, v: T): Promise<unknown> { return req(tx.objectStore(this.store).put(v)); }
  delete(tx: IDBTransaction, id: string): Promise<unknown> { return req(tx.objectStore(this.store).delete(id)); }
  clear(tx: IDBTransaction): Promise<unknown> { return req(tx.objectStore(this.store).clear()); }
}

export const bookmarksRepo = new Repo<Bookmark>('bookmarks');
export const foldersRepo = new Repo<Folder>('folders');
export const tagsRepo = new Repo<Tag>('tags');
export const trashRepo = new Repo<TrashEntry>('trash');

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
