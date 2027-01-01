import { DEFAULT_LIMITS } from "@look-understand/shared";
import type { Env } from "./env";

export const DEFAULT_GEMINI_MODEL = "gemini-3.8-flash";
/**
 * Ordered fallback models tried once each when the primary model is overloaded, unavailable,
 * or rate-limited (HTTP 404/408/429/5xx or network failure). Chosen from Google AI Studio
 * free-tier per-model quotas:
 * - gemini-3.6-flash: 5 RPM / 250K TPM / 20 RPD — quality-first backup
 * - gemini-3.5-flash-lite: 15 RPM / 250K TPM / 500 RPD — large daily headroom
 * - gemini-3.1-flash-lite: 15 RPM / 250K TPM / 500 RPD — another separate daily bucket
 * Set GEMINI_FALLBACK_MODELS to "" or "off" to disable.
 */
export const DEFAULT_GEMINI_FALLBACK_MODELS = [
  "gemini-3.6-flash",
  "gemini-3.5-flash-lite",
  "gemini-3.1-flash-lite",
] as const;
export const DEFAULT_GEMINI_BASE_URL = "https://generativelanguage.googleapis.com";
/**
 * Medium thinking effort gives noticeably better answers on complex menus/labels; the user
 * compared low and medium in real use and preferred medium. Override with GEMINI_THINKING_LEVEL.
 */
export const DEFAULT_THINKING_LEVEL = "medium";
/**
 * Total Gemini timeout budget for one analyze/followup request (primary retries and all fallback
 * models share it). Harder images can make Gemini 3.8 Flash think for 45s+, so the budget is 90s
 * while the browser client waits 130s. Inside this budget each model gets its own slice (see
 * worker/src/ai/gemini.ts) so a slow primary still leaves room for faster fallback models.
 */
export const DEFAULT_REQUEST_TIMEOUT_MS = 90_000;
export const DEFAULT_ALLOWED_ORIGINS = "http://localhost:5173,http://localhost:4173";

const THINKING_LEVELS = new Set(["minimal", "low", "medium", "high"]);
const DISABLED_FALLBACK_PATTERN = /^(off|none|false|disabled)$/i;
const MAX_FALLBACK_MODELS = 8;

export interface AppConfig {
  geminiModel: string;
  /** Ordered fallback models; empty array disables automatic fallback. */
  geminiFallbackModels: string[];
  /** Empty string means "omit thinkingConfig" (for models that do not support it). */
  geminiThinkingLevel: string;
  geminiApiBaseUrl: string;
  clientRateLimitPerMinute: number;
  maxImageBytes: number;
  /** Total timeout budget for one Gemini analyze/followup call, including retries and fallback. */
  requestTimeoutMs: number;
  allowedOrigins: string[];
}

function boundedInt(raw: string | undefined, fallback: number, min: number, max: number): number {
  if (raw === undefined || raw.trim() === "") return fallback;
  const value = Number(raw);
  if (!Number.isFinite(value)) return fallback;
  return Math.min(max, Math.max(min, Math.floor(value)));
}

function parseThinkingLevel(raw: string | undefined): string {
  if (raw === undefined) return DEFAULT_THINKING_LEVEL;
  const value = raw.trim().toLowerCase();
  if (value === "" || value === "off" || value === "none" || value === "false") return "";
  return THINKING_LEVELS.has(value) ? value : DEFAULT_THINKING_LEVEL;
}

function parseFallbackModels(
  primary: string,
  rawList: string | undefined,
  legacyRaw: string | undefined,
): string[] {
  const source = rawList !== undefined ? rawList : legacyRaw;
  if (source === undefined) {
    return DEFAULT_GEMINI_FALLBACK_MODELS.filter((model) => model !== primary);
  }
  const value = source.trim();
  if (!value || DISABLED_FALLBACK_PATTERN.test(value)) return [];
  const models: string[] = [];
  for (const entry of value.split(",")) {
    const model = entry.trim();
    if (!model || model === primary || DISABLED_FALLBACK_PATTERN.test(model)) continue;
    if (models.includes(model)) continue;
    models.push(model);
    if (models.length >= MAX_FALLBACK_MODELS) break;
  }
  return models;
}

function parseOrigins(raw: string | undefined): string[] {
  const source = raw ?? DEFAULT_ALLOWED_ORIGINS;
  return source
    .split(",")
    .map((origin) => origin.trim().replace(/\/+$/, ""))
    .filter((origin) => origin.length > 0);
}

export function loadConfig(env: Env): AppConfig {
  const baseUrl = (env.GEMINI_API_BASE_URL ?? DEFAULT_GEMINI_BASE_URL).trim().replace(/\/+$/, "");
  const geminiModel = (env.GEMINI_MODEL ?? "").trim() || DEFAULT_GEMINI_MODEL;
  return {
    geminiModel,
    geminiFallbackModels: parseFallbackModels(
      geminiModel,
      env.GEMINI_FALLBACK_MODELS,
      env.GEMINI_FALLBACK_MODEL,
    ),
    geminiThinkingLevel: parseThinkingLevel(env.GEMINI_THINKING_LEVEL),
    geminiApiBaseUrl: baseUrl || DEFAULT_GEMINI_BASE_URL,
    clientRateLimitPerMinute: boundedInt(
      env.CLIENT_RATE_LIMIT_PER_MINUTE,
      DEFAULT_LIMITS.clientRateLimitPerMinute,
      1,
      600,
    ),
    maxImageBytes: boundedInt(env.MAX_IMAGE_BYTES, DEFAULT_LIMITS.maxImageBytes, 50_000, 10_000_000),
    requestTimeoutMs: boundedInt(env.REQUEST_TIMEOUT_MS, DEFAULT_REQUEST_TIMEOUT_MS, 3_000, 110_000),
    allowedOrigins: parseOrigins(env.ALLOWED_ORIGINS),
  };
}

export function isOriginAllowed(origin: string, allowedOrigins: string[]): boolean {
  if (allowedOrigins.includes("*")) return true;
  const normalized = origin.trim().replace(/\/+$/, "");
  return allowedOrigins.includes(normalized);
}
