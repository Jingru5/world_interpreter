import {
  DEFAULT_CONTEXT_PREFERENCES,
  DEFAULT_TARGET_LANGUAGE,
  EXPLANATION_STYLES,
  isValidApiKeyFormat,
  normalizeApiKey,
  type ExplanationStyle,
  type UserContextLocation,
  type UserContextPreferences,
} from "@look-understand/shared";
import { translate } from "../i18n/translate";

export const SETTINGS_STORAGE_KEY = "lu.settings.v1";

/** Display-only text sizes for AI results and follow-up answers (never sent to the AI). */
export const RESPONSE_FONT_SIZES = ["normal", "large", "xlarge"] as const;
export type ResponseFontSize = (typeof RESPONSE_FONT_SIZES)[number];

export interface ManualLocation {
  country: string;
  region: string;
  city: string;
}

export interface DetectedLocation {
  country: string;
  countryCode: string;
  region: string;
  city?: string;
  /** Timestamp of the reverse-geocoding. Raw coordinates are never stored. */
  detectedAt: number;
}

export interface Settings {
  /** Personal Gemini API key, stored only in this browser's localStorage. Empty when not set. */
  apiKey: string;
  targetLanguage: string;
  /** Font size used to display recognition results and follow-up answers. */
  responseFontSize: ResponseFontSize;
  autoDetect: boolean;
  manualLocation: ManualLocation;
  manualLocked: boolean;
  detectedLocation: DetectedLocation | null;
  preferences: UserContextPreferences;
}

export function createDefaultSettings(): Settings {
  return {
    apiKey: "",
    targetLanguage: DEFAULT_TARGET_LANGUAGE,
    responseFontSize: "normal",
    autoDetect: true,
    manualLocation: { country: "", region: "", city: "" },
    manualLocked: false,
    detectedLocation: null,
    preferences: { ...DEFAULT_CONTEXT_PREFERENCES },
  };
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function isExplanationStyle(value: unknown): value is ExplanationStyle {
  return typeof value === "string" && (EXPLANATION_STYLES as readonly string[]).includes(value);
}

function isResponseFontSize(value: unknown): value is ResponseFontSize {
  return typeof value === "string" && (RESPONSE_FONT_SIZES as readonly string[]).includes(value);
}

function cleanText(value: unknown, maxLength: number): string {
  return typeof value === "string" ? value.trim().slice(0, maxLength) : "";
}

function boolOr(value: unknown, fallback: boolean): boolean {
  return typeof value === "boolean" ? value : fallback;
}

function defaultStorage(): Storage | null {
  try {
    return typeof globalThis.localStorage !== "undefined" ? globalThis.localStorage : null;
  } catch {
    return null;
  }
}

function sanitizeDetected(raw: unknown): DetectedLocation | null {
  if (!isRecord(raw)) return null;
  const country = cleanText(raw.country, 80);
  const countryCode = cleanText(raw.countryCode, 8).toUpperCase();
  if (!country && !countryCode) return null;
  const detectedAt = typeof raw.detectedAt === "number" && Number.isFinite(raw.detectedAt) ? raw.detectedAt : 0;
  const detected: DetectedLocation = {
    country: country || countryCode,
    countryCode,
    region: cleanText(raw.region, 80),
    detectedAt,
  };
  const city = cleanText(raw.city, 80);
  if (city) detected.city = city;
  return detected;
}

function sanitizePreferences(raw: unknown, defaults: UserContextPreferences): UserContextPreferences {
  if (!isRecord(raw)) return { ...defaults };
  return {
    explanationStyle: isExplanationStyle(raw.explanationStyle) ? raw.explanationStyle : defaults.explanationStyle,
    culturalContext: boolOr(raw.culturalContext, defaults.culturalContext),
    dateTimeAwareness: boolOr(raw.dateTimeAwareness, defaults.dateTimeAwareness),
    seasonalContext: boolOr(raw.seasonalContext, defaults.seasonalContext),
    localEvents: boolOr(raw.localEvents, defaults.localEvents),
  };
}

/** Loads settings from localStorage, falling back to defaults for missing or corrupted data. */
export function loadSettings(storage: Storage | null = defaultStorage()): Settings {
  const defaults = createDefaultSettings();
  if (!storage) return defaults;
  let raw: string | null = null;
  try {
    raw = storage.getItem(SETTINGS_STORAGE_KEY);
  } catch {
    return defaults;
  }
  if (!raw) return defaults;
  let parsed: unknown;
  try {
    parsed = JSON.parse(raw);
  } catch {
    return defaults;
  }
  if (!isRecord(parsed)) return defaults;

  const manual = isRecord(parsed.manualLocation) ? parsed.manualLocation : {};
  const targetLanguage = cleanText(parsed.targetLanguage, 20) || defaults.targetLanguage;
  const storedApiKey = typeof parsed.apiKey === "string" ? normalizeApiKey(parsed.apiKey) : "";
  const apiKey = isValidApiKeyFormat(storedApiKey) ? storedApiKey : "";
  return {
    apiKey,
    targetLanguage,
    responseFontSize: isResponseFontSize(parsed.responseFontSize)
      ? parsed.responseFontSize
      : defaults.responseFontSize,
    autoDetect: boolOr(parsed.autoDetect, defaults.autoDetect),
    manualLocation: {
      country: cleanText(manual.country, 80),
      region: cleanText(manual.region, 80),
      city: cleanText(manual.city, 80),
    },
    manualLocked: boolOr(parsed.manualLocked, defaults.manualLocked),
    detectedLocation: sanitizeDetected(parsed.detectedLocation),
    preferences: sanitizePreferences(parsed.preferences, defaults.preferences),
  };
}

export function saveSettings(settings: Settings, storage: Storage | null = defaultStorage()): void {
  if (!storage) return;
  try {
    storage.setItem(SETTINGS_STORAGE_KEY, JSON.stringify(settings));
  } catch {
    // Storage may be full or unavailable (private mode); settings still work in memory.
  }
}

export type LocationOrigin = "manual-locked" | "detected" | "manual" | "stale-detected" | "unknown";

export interface ResolvedLocation {
  location: UserContextLocation;
  origin: LocationOrigin;
  countryCode?: string;
}

function manualToContext(manual: ManualLocation): UserContextLocation | null {
  const country = manual.country.trim();
  if (!country) return null;
  const location: UserContextLocation = { country, region: manual.region.trim(), source: "manual" };
  const city = manual.city.trim();
  if (city) location.city = city;
  return location;
}

function detectedToContext(detected: DetectedLocation): UserContextLocation {
  const location: UserContextLocation = {
    country: detected.country.trim() || detected.countryCode.trim() || "未知",
    region: detected.region.trim(),
    source: "gps",
  };
  const city = detected.city?.trim();
  if (city) location.city = city;
  return location;
}

/**
 * Location precedence:
 * locked manual > detected (if auto-detect on) > manual > last detected > unknown.
 */
export function resolveLocation(settings: Settings): ResolvedLocation {
  const manual = manualToContext(settings.manualLocation);
  const detected = settings.detectedLocation;

  if (settings.manualLocked && manual) {
    return { location: manual, origin: "manual-locked" };
  }
  if (settings.autoDetect && detected) {
    const countryCode = detected.countryCode.trim().toUpperCase();
    return {
      location: detectedToContext(detected),
      origin: "detected",
      ...(countryCode ? { countryCode } : {}),
    };
  }
  if (manual) {
    return { location: manual, origin: "manual" };
  }
  if (detected) {
    const countryCode = detected.countryCode.trim().toUpperCase();
    return {
      location: detectedToContext(detected),
      origin: "stale-detected",
      ...(countryCode ? { countryCode } : {}),
    };
  }
  return { location: { country: "未知", region: "", source: "manual" }, origin: "unknown" };
}

export function formatLocationLabel(
  location: Pick<UserContextLocation, "country" | "region" | "city">,
): string {
  return [location.country, location.region, location.city]
    .map((part) => part?.trim())
    .filter((part): part is string => Boolean(part))
    .join(" · ");
}

const ORIGIN_SUFFIX: Record<Exclude<LocationOrigin, "unknown">, string> = {
  "manual-locked": "手动 · 已锁定",
  detected: "自动定位",
  manual: "手动",
  "stale-detected": "上次定位",
};

/** Human-readable description of the location that currently applies to AI requests. */
export function describeResolvedLocation(resolved: ResolvedLocation, language: string = "zh-CN"): string {
  if (resolved.origin === "unknown") {
    return translate("未设置（暂不结合位置信息）", undefined, language);
  }
  const origin = translate(ORIGIN_SUFFIX[resolved.origin], undefined, language);
  return translate("{location}（{origin}）", { location: formatLocationLabel(resolved.location), origin }, language);
}
