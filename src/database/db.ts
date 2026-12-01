/**
 * ÚNICO arquivo que toca `indexedDB`. Só o service worker (origem chrome-extension://) abre o banco;
 * páginas e popup falam com ele por mensagens. Um teste audita isso.
 */
import { DB_NAME, DB_VERSION } from '@/core/constants';
import { AppError } from '@/core/errors';
import { STORES } from './schema';

export type StorageReason = 'create-refused' | 'migration-failed' | 'newer-schema' | 'quota' | 'blocked' | 'open-failed';

export class StorageError extends AppError {
  constructor(public reason: StorageReason, message: string, details?: unknown) { super('STORAGE', message, { reason, ...(details as object) }); }
}

/** Política de criação: consultada ANTES de abrir. Se recusar e o banco não existir, nada é criado. */
type CreatePolicy = () => boolean | Promise<boolean>;
let createPolicy: CreatePolicy | null = null;
export function setCreatePolicy(p: CreatePolicy | null): void { createPolicy = p; }

let connection: Promise<IDBDatabase> | null = null;
let lastUpgrade: { from: number; to: number } | null = null;
export const takeLastUpgrade = () => { const u = lastUpgrade; lastUpgrade = null; return u; };

function classify(err: unknown): StorageError {
  const name = (err as { name?: string } | null)?.name ?? '';
  const msg = (err as { message?: string } | null)?.message ?? String(err);
  if (name === 'QuotaExceededError') return new StorageError('quota', 'Sem espaço disponível para gravar.');
  if (name === 'VersionError') return new StorageError('newer-schema', 'O banco foi criado por uma versão mais nova do Fenix.');
  return new StorageError('open-failed', `Não foi possível abrir o banco: ${msg}`);
}

function upgrade(db: IDBDatabase, tx: IDBTransaction, oldVersion: number): void {
  // Migração atômica (transação versionchange): se algo lançar, o banco continua na versão anterior.
  for (const [name, spec] of Object.entries(STORES)) {
    const store = db.objectStoreNames.contains(name) ? tx.objectStore(name) : db.createObjectStore(name, { keyPath: spec.keyPath });
    for (const ix of spec.indexes) {
      if (!store.indexNames.contains(ix.name)) store.createIndex(ix.name, ix.keyPath, { multiEntry: !!ix.multiEntry, unique: !!ix.unique });
    }
  }
  lastUpgrade = { from: oldVersion, to: DB_VERSION };
}

export async function openDb(): Promise<IDBDatabase> {
  if (connection) return connection;
  const allow = createPolicy ? await createPolicy() : true;
  const p = new Promise<IDBDatabase>((resolve, reject) => {
    let refused = false;
    let migrationError: unknown = null;
    const req = indexedDB.open(DB_NAME, DB_VERSION);
    req.onupgradeneeded = (ev) => {
      const tx = req.transaction as IDBTransaction;
      if (ev.oldVersion === 0 && !allow) { refused = true; tx.abort(); return; }
      try { upgrade(req.result, tx, ev.oldVersion); } catch (e) { migrationError = e; tx.abort(); }
    };
    req.onsuccess = () => {
      const db = req.result;
      db.onversionchange = () => { db.close(); connection = null; };
      resolve(db);
    };
    req.onerror = () => {
      if (refused) reject(new StorageError('create-refused', 'A criação do banco foi recusada: existem sinais de dados anteriores.'));
      else if (migrationError) reject(new StorageError('migration-failed', `A migração do banco falhou: ${(migrationError as Error).message}`));
      else reject(classify(req.error));
    };
    req.onblocked = () => reject(new StorageError('blocked', 'Outra janela do Fenix está usando uma versão anterior do banco.'));
  });
  connection = p;
  try { return await p; } catch (e) { connection = null; throw e; }
}

export function closeDb(): void {
  const c = connection; connection = null;
  void c?.then((db) => db.close()).catch(() => {});
}

/** Há um banco com esse nome? (não cria nada) */
export async function databaseExists(): Promise<boolean> {
  try { return (await indexedDB.databases()).some((d) => d.name === DB_NAME); } catch { return false; }
}

/** Somente para testes. Zera também a política de criação (ela já vazou entre testes). */
export async function deleteDatabase(): Promise<void> {
  closeDb();
  createPolicy = null;
  await new Promise<void>((res, rej) => { const r = indexedDB.deleteDatabase(DB_NAME); r.onsuccess = () => res(); r.onerror = () => rej(r.error); r.onblocked = () => res(); });
}

export const req = <T>(r: IDBRequest<T>): Promise<T> => new Promise((res, rej) => { r.onsuccess = () => res(r.result); r.onerror = () => rej(r.error); });
const done = (tx: IDBTransaction): Promise<void> => new Promise((res, rej) => {
  tx.oncomplete = () => res(); tx.onerror = () => rej(tx.error); tx.onabort = () => rej(tx.error ?? new Error('Transação abortada'));
});

/** Executa `fn` numa transação. Todas as escritas de UMA operação ficam na MESMA transação. */
export async function withTx<T>(stores: string[], mode: IDBTransactionMode, fn: (tx: IDBTransaction) => Promise<T> | T): Promise<T> {
  const db = await openDb();
  const tx = db.transaction(stores, mode);
  const finished = done(tx);
  try {
    const out = await fn(tx);
    await finished;
    return out;
  } catch (e) {
    try { tx.abort(); } catch { /* já finalizada */ }
    finished.catch(() => {});
    if ((e as { name?: string })?.name === 'QuotaExceededError') throw new StorageError('quota', 'Sem espaço disponível para gravar.');
    throw e;
  }
}
