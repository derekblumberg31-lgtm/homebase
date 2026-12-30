import { STORES, type StoreName } from './types';

/**
 * One IndexedDB database for everything Domora keeps. Each schema version adds its changes in
 * MIGRATIONS; IndexedDB runs every step between the stored version and DB_VERSION in order.
 */
/** The app's old name. Every saved home is stored under it, so it never changes. */
export const DB_NAME = 'homebase';
export const DB_VERSION = 1;

type Migration = (db: IDBDatabase) => void;

const MIGRATIONS: Record<number, Migration> = {
  1: (db) => {
    for (const name of STORES) {
      if (!db.objectStoreNames.contains(name)) db.createObjectStore(name, { keyPath: 'id' });
    }
  },
};

/** A write IndexedDB refused (usually a full device). Its own type, so the app can report one no screen handled. */
export class NotSavedError extends Error {
  constructor(cause?: unknown) {
    super('The change was not saved.', { cause });
  }
}

let opening: Promise<IDBDatabase> | null = null;

export function openDatabase(name = DB_NAME): Promise<IDBDatabase> {
  if (opening && name === DB_NAME) return opening;
  const promise = new Promise<IDBDatabase>((resolve, reject) => {
    const request = indexedDB.open(name, DB_VERSION);
    request.onupgradeneeded = (event) => {
      const db = request.result;
      for (let version = event.oldVersion + 1; version <= DB_VERSION; version += 1) {
        MIGRATIONS[version]?.(db);
      }
    };
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
    request.onblocked = () => reject(new Error('Close other Domora tabs to finish updating.'));
  });
  if (name === DB_NAME) opening = promise;
  return promise;
}

function run<T>(db: IDBDatabase, store: StoreName, mode: IDBTransactionMode, fn: (s: IDBObjectStore) => IDBRequest | void): Promise<T> {
  return new Promise<T>((resolve, reject) => {
    const tx = db.transaction(store, mode);
    let result: T;
    const failure = () => (mode === 'readwrite' ? new NotSavedError(tx.error) : tx.error);
    tx.oncomplete = () => resolve(result);
    tx.onerror = () => reject(failure());
    tx.onabort = () => reject(failure());
    try {
      const request = fn(tx.objectStore(store));
      if (request) request.onsuccess = () => (result = request.result as T);
    } catch (error) {
      // A row IndexedDB refuses throws here; without the abort, the rows before it would still commit.
      tx.abort();
      reject(error);
    }
  });
}

export interface Database {
  all<T>(store: StoreName): Promise<T[]>;
  get<T>(store: StoreName, id: string): Promise<T | undefined>;
  put<T>(store: StoreName, value: T): Promise<void>;
  putMany<T>(store: StoreName, values: T[]): Promise<void>;
  remove(store: StoreName, id: string): Promise<void>;
  clear(store: StoreName): Promise<void>;
  /** Empties every store and writes these rows in one transaction: it all lands, or nothing changes. */
  replaceAll(rows: Partial<Record<StoreName, unknown[]>>): Promise<void>;
}

export async function createDatabase(name = DB_NAME): Promise<Database> {
  const db = await openDatabase(name);
  return {
    all: <T>(store: StoreName) => run<T[]>(db, store, 'readonly', (s) => s.getAll()).then((rows) => rows ?? []),
    get: <T>(store: StoreName, id: string) => run<T | undefined>(db, store, 'readonly', (s) => s.get(id)),
    put: (store, value) => run<void>(db, store, 'readwrite', (s) => s.put(value)),
    putMany: (store, values) =>
      run<void>(db, store, 'readwrite', (s) => {
        for (const value of values) s.put(value);
      }),
    remove: (store, id) => run<void>(db, store, 'readwrite', (s) => s.delete(id)),
    clear: (store) => run<void>(db, store, 'readwrite', (s) => s.clear()),
    replaceAll: (rows) =>
      new Promise<void>((resolve, reject) => {
        const tx = db.transaction([...STORES], 'readwrite');
        tx.oncomplete = () => resolve();
        tx.onerror = () => reject(new NotSavedError(tx.error));
        tx.onabort = () => reject(new NotSavedError(tx.error));
        try {
          for (const name of STORES) {
            const store = tx.objectStore(name);
            store.clear();
            for (const row of rows[name] ?? []) store.put(row);
          }
        } catch (error) {
          tx.abort();
          reject(error);
        }
      }),
  };
}
