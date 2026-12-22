"use client";

/**
 * The user's own sound files, one per cue, kept in IndexedDB
 * (localStorage is too small for audio). Only the file name goes into settings.
 */
const DB = "merry-christmas-draw-sounds";
const LEGACY_DB = "fti-christmas-draw-sounds";
const STORE = "files";

// Keep existing uploads in place, including in browsers that cannot list databases.
async function databaseName() {
  if (!indexedDB.databases) return LEGACY_DB;
  const names = (await indexedDB.databases()).map((db) => db.name);
  return names.includes(LEGACY_DB) && !names.includes(DB) ? LEGACY_DB : DB;
}

async function open(): Promise<IDBDatabase> {
  const name = await databaseName();
  return new Promise((resolve, reject) => {
    const req = indexedDB.open(name, 1);
    req.onupgradeneeded = () => req.result.createObjectStore(STORE);
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

async function run<T>(
  mode: IDBTransactionMode,
  fn: (s: IDBObjectStore) => IDBRequest<T>,
): Promise<T> {
  const db = await open();
  try {
    return await new Promise<T>((resolve, reject) => {
      const transaction = db.transaction(STORE, mode);
      const request = fn(transaction.objectStore(STORE));
      transaction.oncomplete = () => resolve(request.result);
      transaction.onabort = () => reject(transaction.error ?? new Error("Sound file transaction aborted"));
    });
  } finally {
    db.close();
  }
}

export const saveSoundFile = (cue: string, data: ArrayBuffer) =>
  run("readwrite", (s) => s.put(data, cue));
export const deleteSoundFile = (cue: string) =>
  run("readwrite", (s) => s.delete(cue));

export async function loadSoundFiles(): Promise<Map<string, ArrayBuffer>> {
  const out = new Map<string, ArrayBuffer>();
  let db: IDBDatabase | undefined;
  try {
    db = await open();
    await new Promise<void>((resolve, reject) => {
      const req = db!.transaction(STORE).objectStore(STORE).openCursor();
      req.onsuccess = () => {
        const c = req.result;
        if (!c) return resolve();
        out.set(String(c.key), c.value as ArrayBuffer);
        c.continue();
      };
      req.onerror = () => reject(req.error);
    });
  } catch {
    /* private mode / no IndexedDB: built-in sounds only */
  } finally {
    db?.close();
  }
  return out;
}
