import { useEffect, useState } from "react";
import {
  loadDailyUsage,
  USAGE_CHANGED_EVENT,
  USAGE_STORAGE_KEY,
  type DailyUsage,
} from "../lib/usage";

/** Subscribes to the local daily AI usage counter and resets it when the Pacific day rolls over. */
export function useDailyUsage(): DailyUsage {
  const [usage, setUsage] = useState<DailyUsage>(() => loadDailyUsage());

  useEffect(() => {
    const refresh = () => setUsage(loadDailyUsage());
    const handleStorage = (event: StorageEvent) => {
      if (event.key === null || event.key === USAGE_STORAGE_KEY) refresh();
    };
    const handleVisibility = () => {
      if (document.visibilityState === "visible") refresh();
    };
    window.addEventListener(USAGE_CHANGED_EVENT, refresh);
    window.addEventListener("storage", handleStorage);
    window.addEventListener("focus", refresh);
    document.addEventListener("visibilitychange", handleVisibility);
    return () => {
      window.removeEventListener(USAGE_CHANGED_EVENT, refresh);
      window.removeEventListener("storage", handleStorage);
      window.removeEventListener("focus", refresh);
      document.removeEventListener("visibilitychange", handleVisibility);
    };
  }, []);

  return usage;
}
