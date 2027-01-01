import type { UserContextPreferences } from "@look-understand/shared";
import { useCallback, useState } from "react";
import {
  createDefaultSettings,
  loadSettings,
  saveSettings,
  type ManualLocation,
  type Settings,
} from "../lib/settings";

export interface SettingsApi {
  settings: Settings;
  updateSettings: (patch: Partial<Settings>) => void;
  updatePreferences: (patch: Partial<UserContextPreferences>) => void;
  setManualLocation: (patch: Partial<ManualLocation>) => void;
  resetSettings: () => void;
}

/** Settings persisted in localStorage (key `lu.settings.v1`). */
export function useSettings(): SettingsApi {
  const [settings, setSettings] = useState<Settings>(() => loadSettings());

  const mutate = useCallback((updater: (previous: Settings) => Settings) => {
    setSettings((previous) => {
      const next = updater(previous);
      saveSettings(next);
      return next;
    });
  }, []);

  const updateSettings = useCallback(
    (patch: Partial<Settings>) => mutate((previous) => ({ ...previous, ...patch })),
    [mutate],
  );

  const updatePreferences = useCallback(
    (patch: Partial<UserContextPreferences>) =>
      mutate((previous) => ({ ...previous, preferences: { ...previous.preferences, ...patch } })),
    [mutate],
  );

  const setManualLocation = useCallback(
    (patch: Partial<ManualLocation>) =>
      mutate((previous) => ({ ...previous, manualLocation: { ...previous.manualLocation, ...patch } })),
    [mutate],
  );

  const resetSettings = useCallback(() => mutate(() => createDefaultSettings()), [mutate]);

  return { settings, updateSettings, updatePreferences, setManualLocation, resetSettings };
}
