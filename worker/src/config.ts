import { DEFAULT_LIMITS } from "@look-understand/shared";
import type { Env } from "./env";

export const DEFAULT_GEMINI_MODEL = "gemini-3.8-flash";
/**
 * Backup model used once when the primary model is overloaded or unavailable
 * (HTTP 404/408/5xx or network failure). Set GEMINI_FALLBACK_MODEL to "" or "off" to disable.
 */
export const DEFAULT_GEMINI_FALLBACK_MODEL = "gemini-3.6-flash";
export const DEFAULT_GEMINI_BASE_URL = "https://generativelanguage.googleapis.com";
export const DEFAULT_THINKING_LEVEL = "low";
/**
 * Total Gemini timeout budget for one analyze/followup request (retries and the backup model
 * share it). Harder images can make Gemini 3.8 Flash think for 45s+; 75s stays below
 * Cloudflare's ~90s outbound-fetch cutoff while leaving the browser client (110s) room to
 * receive the error.
 */
export const DEFAULT_REQUEST_TIMEOUT_MS = 75_000;
export const DEFAULT_ALLOWED_ORIGINS = "http://localhost:5173,http://localhost:4173";

const THINKING_LEVELS = new Set(["minimal", "low", "medium", "high"]);

export interface AppConfig {
  geminiModel: string;
  /** Empty string disables automatic fallback to a backup model. */
  geminiFallbackModel: string;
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

function parseFallbackModel(raw: string | undefined, primary: string): string {
  if (raw === undefined) {
    return DEFAULT_GEMINI_FALLBACK_MODEL === primary ? "" : DEFAULT_GEMINI_FALLBACK_MODEL;
  }
  const value = raw.trim();
  if (!value || /^(off|none|false|disabled)$/i.test(value)) return "";
  return value === primary ? "" : value;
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
    geminiFallbackModel: parseFallbackModel(env.GEMINI_FALLBACK_MODEL, geminiModel),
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
