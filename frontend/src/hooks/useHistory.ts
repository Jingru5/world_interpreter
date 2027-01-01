import { useCallback, useEffect, useState } from "react";
import {
  clearHistory,
  deleteHistoryEntry,
  HISTORY_LIMIT,
  listHistory,
  saveHistoryEntry,
  type HistoryEntry,
} from "../lib/history";

export interface HistoryApi {
  entries: HistoryEntry[];
  ready: boolean;
  addEntry: (entry: HistoryEntry) => void;
  removeEntry: (id: string) => void;
  clearAll: () => Promise<void>;
}

function sortNewestFirst(entries: HistoryEntry[]): HistoryEntry[] {
  return [...entries].sort((a, b) => b.createdAt - a.createdAt);
}

/** Optional local history stored in IndexedDB (no server persistence). */
export function useHistory(): HistoryApi {
  const [entries, setEntries] = useState<HistoryEntry[]>([]);
  const [ready, setReady] = useState(false);

  useEffect(() => {
    let active = true;
    void listHistory()
      .then((stored) => {
        if (!active) return;
        setEntries((previous) => {
          const byId = new Map<string, HistoryEntry>();
          for (const entry of [...stored, ...previous]) byId.set(entry.id, entry);
          return sortNewestFirst([...byId.values()]).slice(0, HISTORY_LIMIT);
        });
        setReady(true);
      })
      .catch(() => {
        if (active) setReady(true);
      });
    return () => {
      active = false;
    };
  }, []);

  const addEntry = useCallback((entry: HistoryEntry) => {
    setEntries((previous) =>
      sortNewestFirst([entry, ...previous.filter((item) => item.id !== entry.id)]).slice(0, HISTORY_LIMIT),
    );
    void saveHistoryEntry(entry);
  }, []);

  const removeEntry = useCallback((id: string) => {
    setEntries((previous) => previous.filter((item) => item.id !== id));
    void deleteHistoryEntry(id);
  }, []);

  const clearAll = useCallback(async () => {
    setEntries([]);
    await clearHistory();
  }, []);

  return { entries, ready, addEntry, removeEntry, clearAll };
}
