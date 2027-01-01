import { MAX_HISTORY_ENTRIES, type AnalysisResult, type SceneType } from "@look-understand/shared";

/** One saved analysis. Images are stored only in this browser's IndexedDB. */
export interface HistoryEntry {
  id: string;
  createdAt: number;
  title: string;
  scene: SceneType;
  result: AnalysisResult;
  /** First compressed image (JPEG data URL) — kept so follow-up questions can reuse it. */
  imageDataUrl: string;
  /** All compressed images (JPEG data URLs) when more than one photo was analyzed. */
  imageDataUrls?: string[];
  thumbnailDataUrl?: string;
}

/** Returns every saved image for an entry, tolerating older single-image history entries. */
export function entryImages(entry: Pick<HistoryEntry, "imageDataUrl" | "imageDataUrls">): string[] {
  if (Array.isArray(entry.imageDataUrls)) {
    const cleaned = entry.imageDataUrls.filter((url) => typeof url === "string" && url.length > 0);
    if (cleaned.length > 0) return cleaned;
  }
  return entry.imageDataUrl ? [entry.imageDataUrl] : [];
}

export const HISTORY_DB_NAME = "look-understand";
export const HISTORY_DB_VERSION = 1;
export const HISTORY_STORE = "history";
export const HISTORY_LIMIT = MAX_HISTORY_ENTRIES;

function getIndexedDb(): IDBFactory | null {
  try {
    return typeof indexedDB !== "undefined" ? indexedDB : null;
  } catch {
    return null;
  }
}

function openDatabase(factory: IDBFactory): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const request = factory.open(HISTORY_DB_NAME, HISTORY_DB_VERSION);
    request.onupgradeneeded = () => {
      const db = request.result;
      if (!db.objectStoreNames.contains(HISTORY_STORE)) {
        const store = db.createObjectStore(HISTORY_STORE, { keyPath: "id" });
        store.createIndex("createdAt", "createdAt", { unique: false });
      }
    };
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error ?? new Error("IndexedDB open failed"));
    request.onblocked = () => reject(new Error("IndexedDB open blocked"));
  });
}

function requestToPromise<T>(request: IDBRequest<T>): Promise<T> {
  return new Promise((resolve, reject) => {
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error ?? new Error("IndexedDB request failed"));
  });
}

function transactionDone(tx: IDBTransaction): Promise<void> {
  return new Promise((resolve, reject) => {
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error ?? new Error("IndexedDB transaction failed"));
    tx.onabort = () => reject(tx.error ?? new Error("IndexedDB transaction aborted"));
  });
}

function sortNewestFirst(entries: HistoryEntry[]): HistoryEntry[] {
  return [...entries].sort((a, b) => b.createdAt - a.createdAt);
}

/** Lists saved analyses newest first. Returns [] when IndexedDB is unavailable. */
export async function listHistory(factory: IDBFactory | null = getIndexedDb()): Promise<HistoryEntry[]> {
  if (!factory) return [];
  try {
    const db = await openDatabase(factory);
    try {
      const tx = db.transaction(HISTORY_STORE, "readonly");
      const store = tx.objectStore(HISTORY_STORE);
      const entries = await requestToPromise(store.getAll() as IDBRequest<HistoryEntry[]>);
      await transactionDone(tx);
      return sortNewestFirst(entries);
    } finally {
      db.close();
    }
  } catch {
    return [];
  }
}

/** Saves an entry and prunes the oldest ones beyond HISTORY_LIMIT. Resolves false on failure. */
export async function saveHistoryEntry(
  entry: HistoryEntry,
  factory: IDBFactory | null = getIndexedDb(),
  limit: number = HISTORY_LIMIT,
): Promise<boolean> {
  if (!factory) return false;
  try {
    const db = await openDatabase(factory);
    try {
      const tx = db.transaction(HISTORY_STORE, "readwrite");
      const store = tx.objectStore(HISTORY_STORE);
      store.put(entry);
      const all = await requestToPromise(store.getAll() as IDBRequest<HistoryEntry[]>);
      const sorted = sortNewestFirst(all);
      for (const stale of sorted.slice(limit)) {
        if (stale.id !== entry.id) store.delete(stale.id);
      }
      await transactionDone(tx);
      return true;
    } finally {
      db.close();
    }
  } catch {
    return false;
  }
}

export async function deleteHistoryEntry(
  id: string,
  factory: IDBFactory | null = getIndexedDb(),
): Promise<boolean> {
  if (!factory) return false;
  try {
    const db = await openDatabase(factory);
    try {
      const tx = db.transaction(HISTORY_STORE, "readwrite");
      tx.objectStore(HISTORY_STORE).delete(id);
      await transactionDone(tx);
      return true;
    } finally {
      db.close();
    }
  } catch {
    return false;
  }
}

export async function clearHistory(factory: IDBFactory | null = getIndexedDb()): Promise<boolean> {
  if (!factory) return false;
  try {
    const db = await openDatabase(factory);
    try {
      const tx = db.transaction(HISTORY_STORE, "readwrite");
      tx.objectStore(HISTORY_STORE).clear();
      await transactionDone(tx);
      return true;
    } finally {
      db.close();
    }
  } catch {
    return false;
  }
}
