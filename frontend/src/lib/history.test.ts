import "fake-indexeddb/auto";
import { beforeEach, describe, expect, it } from "vitest";
import { makeEntry } from "../test/fixtures";
import {
  HISTORY_LIMIT,
  clearHistory,
  deleteHistoryEntry,
  listHistory,
  saveHistoryEntry,
  type HistoryEntry,
} from "./history";

function deleteDatabase(): Promise<void> {
  return new Promise((resolve) => {
    const request = indexedDB.deleteDatabase("look-understand");
    request.onsuccess = () => resolve();
    request.onerror = () => resolve();
    request.onblocked = () => resolve();
  });
}

describe("history storage (IndexedDB via fake-indexeddb)", () => {
  beforeEach(async () => {
    await deleteDatabase();
  });

  it("keeps at most 30 entries by default", () => {
    expect(HISTORY_LIMIT).toBe(30);
  });

  it("returns an empty list when nothing is stored", async () => {
    expect(await listHistory()).toEqual([]);
  });

  it("saves entries and lists them newest first", async () => {
    const older = makeEntry({ id: "a", createdAt: 1000, title: "旧记录" });
    const newer: HistoryEntry = makeEntry({ id: "b", createdAt: 3000, title: "新记录" });
    const middle = makeEntry({ id: "c", createdAt: 2000, title: "中间记录" });

    expect(await saveHistoryEntry(older)).toBe(true);
    expect(await saveHistoryEntry(newer)).toBe(true);
    expect(await saveHistoryEntry(middle)).toBe(true);

    const entries = await listHistory();
    expect(entries.map((entry) => entry.id)).toEqual(["b", "c", "a"]);
    expect(entries[0]).toEqual(newer);
  });

  it("keeps the compressed image so follow-up questions can reuse it", async () => {
    const entry = makeEntry({ id: "img", imageDataUrl: "data:image/jpeg;base64,AAAA" });
    await saveHistoryEntry(entry);
    const [stored] = await listHistory();
    expect(stored?.imageDataUrl).toBe("data:image/jpeg;base64,AAAA");
    expect(stored?.result).toEqual(entry.result);
  });

  it("prunes the oldest entries beyond the limit", async () => {
    for (let index = 0; index < 5; index += 1) {
      await saveHistoryEntry(makeEntry({ id: `e${index}`, createdAt: index * 100 }), indexedDB, 3);
    }
    const entries = await listHistory();
    expect(entries.map((entry) => entry.id)).toEqual(["e4", "e3", "e2"]);
  });

  it("overwrites an entry with the same id instead of duplicating it", async () => {
    await saveHistoryEntry(makeEntry({ id: "same", createdAt: 1000, title: "第一版" }));
    await saveHistoryEntry(makeEntry({ id: "same", createdAt: 2000, title: "第二版" }));
    const entries = await listHistory();
    expect(entries).toHaveLength(1);
    expect(entries[0]?.title).toBe("第二版");
  });

  it("deletes a single entry", async () => {
    await saveHistoryEntry(makeEntry({ id: "keep", createdAt: 1000 }));
    await saveHistoryEntry(makeEntry({ id: "drop", createdAt: 2000 }));
    expect(await deleteHistoryEntry("drop")).toBe(true);
    expect((await listHistory()).map((entry) => entry.id)).toEqual(["keep"]);
  });

  it("clears all entries", async () => {
    await saveHistoryEntry(makeEntry({ id: "a", createdAt: 1000 }));
    await saveHistoryEntry(makeEntry({ id: "b", createdAt: 2000 }));
    expect(await clearHistory()).toBe(true);
    expect(await listHistory()).toEqual([]);
  });
});

describe("history graceful degradation", () => {
  it("returns safe fallbacks when IndexedDB is unavailable", async () => {
    const entry = makeEntry();
    expect(await listHistory(null)).toEqual([]);
    expect(await saveHistoryEntry(entry, null)).toBe(false);
    expect(await deleteHistoryEntry(entry.id, null)).toBe(false);
    expect(await clearHistory(null)).toBe(false);
  });

  it("returns safe fallbacks when the IndexedDB factory throws", async () => {
    const broken = {
      open: () => {
        throw new Error("IndexedDB disabled");
      },
    } as unknown as IDBFactory;
    expect(await listHistory(broken)).toEqual([]);
    expect(await saveHistoryEntry(makeEntry(), broken)).toBe(false);
    expect(await clearHistory(broken)).toBe(false);
  });
});
