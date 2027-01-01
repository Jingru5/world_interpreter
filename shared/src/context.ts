export const EXPLANATION_STYLES = ["normal", "simple", "detailed"] as const;

export type ExplanationStyle = (typeof EXPLANATION_STYLES)[number];

export type LocationSource = "gps" | "manual";

export interface UserContextLocation {
  country: string;
  region: string;
  city?: string;
  source: LocationSource;
}

export interface UserContextTemporal {
  /** Local device time in ISO-8601 with offset, e.g. 2027-01-01T20:15:00+09:00 */
  localDateTime: string;
  /** IANA timezone, e.g. Asia/Tokyo */
  timezone: string;
  /** Season inferred from location and date, e.g. 冬季 */
  season?: string;
}

export interface UserContextPreferences {
  explanationStyle: ExplanationStyle;
  culturalContext: boolean;
  dateTimeAwareness: boolean;
  seasonalContext: boolean;
  localEvents: boolean;
}

/**
 * Context assembled independently of the AI provider (never contains raw GPS coordinates).
 */
export interface UserContext {
  targetLanguage: string;
  location: UserContextLocation;
  temporal: UserContextTemporal;
  preferences: UserContextPreferences;
}

export const DEFAULT_CONTEXT_PREFERENCES: UserContextPreferences = {
  explanationStyle: "normal",
  culturalContext: true,
  dateTimeAwareness: true,
  seasonalContext: true,
  localEvents: true,
};
