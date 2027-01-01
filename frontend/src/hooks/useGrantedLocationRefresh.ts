import { useEffect, useRef } from "react";
import { getGeolocationPermission, locateDevice } from "../lib/geolocation";
import type { Settings } from "../lib/settings";

const FRESH_LOCATION_MS = 12 * 60 * 60 * 1000;

/**
 * Auto-location is ON by default, but the browser is only asked silently when the user has
 * ALREADY granted geolocation permission. Otherwise we wait until they press "获取当前位置".
 */
export function useGrantedLocationRefresh(
  settings: Settings,
  updateSettings: (patch: Partial<Settings>) => void,
): void {
  const attemptedRef = useRef(false);

  useEffect(() => {
    if (attemptedRef.current) return;
    attemptedRef.current = true;
    if (!settings.autoDetect) return;
    const existing = settings.detectedLocation;
    if (existing && Date.now() - existing.detectedAt < FRESH_LOCATION_MS) return;

    let cancelled = false;
    void (async () => {
      const permission = await getGeolocationPermission();
      if (permission !== "granted" || cancelled) return;
      try {
        const { place } = await locateDevice({ language: settings.targetLanguage });
        if (cancelled) return;
        updateSettings({
          detectedLocation: {
            country: place.country,
            countryCode: place.countryCode,
            region: place.region,
            ...(place.city ? { city: place.city } : {}),
            detectedAt: Date.now(),
          },
        });
      } catch {
        // Silent: the user can still set the location manually or press the button.
      }
    })();

    return () => {
      cancelled = true;
    };
  }, [settings.autoDetect, settings.detectedLocation, settings.targetLanguage, updateSettings]);
}
