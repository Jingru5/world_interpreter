/** Local-only, approximate AI usage counter shown on the landing page. */

import { isValidApiKeyFormat, normalizeApiKey } from "@look-understand/shared";
import { translate } from "../i18n/translate";
import { ApiClientError } from "./api";

export const USAGE_STORAGE_KEY = "lu.usage.v1";
export const USAGE_CHANGED_EVENT = "lu:usage-changed";
export const AI_STUDIO_RATE_LIMIT_URL = "https://aistudio.google.com/rate-limit";

const PACIFIC_TIME_ZONE = "America/Los_Angeles";

export type QuotaNoticeKind = "daily" | "rate" | "unknown";

export interface QuotaNotice {
  kind: QuotaNoticeKind;
  recordedAt: number;
}

export interface DailyUsage {
  /** Calendar day in Pacific Time (Gemini daily quotas reset at midnight Pacific Time). */
  day: string;
  count: number;
  quotaNotice?: QuotaNotice;
}

export interface UsageMutationOptions {
  storage?: Storage | null;
  now?: Date;
}

function defaultStorage(): Storage | null {
  try {
    return typeof globalThis.localStorage !== "undefined" ? globalThis.localStorage : null;
  } catch {
    return null;
  }
}

function resolveStorage(options: UsageMutationOptions): Storage | null {
  return options.storage === undefined ? defaultStorage() : options.storage;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

/** YYYY-MM-DD for the given instant in America/Los_Angeles (handles PST/PDT). */
export function pacificDayKey(date: Date = new Date()): string {
  try {
    const parts = new Intl.DateTimeFormat("en-US", {
      timeZone: PACIFIC_TIME_ZONE,
      year: "numeric",
      month: "2-digit",
      day: "2-digit",
    }).formatToParts(date);
    const pick = (type: Intl.DateTimeFormatPartTypes) => parts.find((part) => part.type === type)?.value ?? "";
    const year = pick("year");
    const month = pick("month");
    const day = pick("day");
    if (year && month && day) return `${year}-${month}-${day}`;
  } catch {
    // Fall through to a fixed UTC-8 approximation if IANA timezone data is unavailable.
  }
  const shifted = new Date(date.getTime() - 8 * 60 * 60 * 1000);
  return shifted.toISOString().slice(0, 10);
}

function emptyUsage(now: Date): DailyUsage {
  return { day: pacificDayKey(now), count: 0 };
}

function sanitizeQuotaNotice(raw: unknown): QuotaNotice | undefined {
  if (!isRecord(raw)) return undefined;
  const kind = raw.kind;
  if (kind !== "daily" && kind !== "rate" && kind !== "unknown") return undefined;
  const recordedAt = raw.recordedAt;
  if (typeof recordedAt !== "number" || !Number.isFinite(recordedAt) || recordedAt <= 0) return undefined;
  return { kind, recordedAt };
}

/** Loads today's counter, resetting automatically when the Pacific calendar day changes. */
export function loadDailyUsage(
  storage: Storage | null = defaultStorage(),
  now: Date = new Date(),
): DailyUsage {
  const fresh = emptyUsage(now);
  if (!storage) return fresh;
  let raw: string | null = null;
  try {
    raw = storage.getItem(USAGE_STORAGE_KEY);
  } catch {
    return fresh;
  }
  if (!raw) return fresh;
  let parsed: unknown;
  try {
    parsed = JSON.parse(raw);
  } catch {
    return fresh;
  }
  if (!isRecord(parsed) || parsed.day !== fresh.day) return fresh;
  const count =
    typeof parsed.count === "number" && Number.isFinite(parsed.count) && parsed.count >= 0
      ? Math.min(1_000_000, Math.floor(parsed.count))
      : 0;
  const quotaNotice = sanitizeQuotaNotice(parsed.quotaNotice);
  return quotaNotice ? { day: fresh.day, count, quotaNotice } : { day: fresh.day, count };
}

function saveDailyUsage(usage: DailyUsage, storage: Storage | null): void {
  if (!storage) return;
  try {
    storage.setItem(USAGE_STORAGE_KEY, JSON.stringify(usage));
  } catch {
    // Storage may be full or unavailable (private mode); the counter is best-effort.
  }
}

function notifyUsageChanged(): void {
  if (typeof window === "undefined") return;
  try {
    window.dispatchEvent(new Event(USAGE_CHANGED_EVENT));
  } catch {
    // ignore
  }
}

/** Records one AI request (analysis, follow-up, or staff-card translation) from this browser. */
export function recordAiRequest(options: UsageMutationOptions = {}): DailyUsage {
  const now = options.now ?? new Date();
  const storage = resolveStorage(options);
  const current = loadDailyUsage(storage, now);
  const count = Math.min(1_000_000, current.count + 1);
  const next: DailyUsage = current.quotaNotice
    ? { day: current.day, count, quotaNotice: current.quotaNotice }
    : { day: current.day, count };
  saveDailyUsage(next, storage);
  notifyUsageChanged();
  return next;
}

/** Classifies the Worker's Chinese quota message without storing any user content. */
export function classifyQuotaMessage(message: string): QuotaNoticeKind {
  if (/今日额度|每日额度|今日配额|每日配额/.test(message)) return "daily";
  if (/频率|每分钟|速率|频繁/.test(message)) return "rate";
  return "unknown";
}

export function recordQuotaNotice(
  message: string,
  options: UsageMutationOptions = {},
): DailyUsage {
  const now = options.now ?? new Date();
  const storage = resolveStorage(options);
  const current = loadDailyUsage(storage, now);
  const next: DailyUsage = {
    day: current.day,
    count: current.count,
    quotaNotice: {
      kind: classifyQuotaMessage(message),
      recordedAt: now.getTime(),
    },
  };
  saveDailyUsage(next, storage);
  notifyUsageChanged();
  return next;
}

/** Clears the quota hint after a request completes successfully. */
export function clearQuotaNotice(options: UsageMutationOptions = {}): DailyUsage {
  const now = options.now ?? new Date();
  const storage = resolveStorage(options);
  const current = loadDailyUsage(storage, now);
  if (!current.quotaNotice) return current;
  const next: DailyUsage = { day: current.day, count: current.count };
  saveDailyUsage(next, storage);
  notifyUsageChanged();
  return next;
}

/**
 * Wraps an AI request (analysis, follow-up, or staff-card translation): counts it when the local
 * key format is valid and records/clears the 429 quota hint. The request function still handles
 * its own key validation.
 */
export async function trackAiUsage<T>(
  apiKey: string,
  request: () => Promise<T>,
  options: UsageMutationOptions = {},
): Promise<T> {
  if (isValidApiKeyFormat(normalizeApiKey(apiKey))) {
    recordAiRequest(options);
  }
  try {
    const result = await request();
    clearQuotaNotice(options);
    return result;
  } catch (error) {
    if (error instanceof ApiClientError && (error.code === "QUOTA_EXCEEDED" || error.code === "RATE_LIMITED")) {
      recordQuotaNotice(error.message, options);
    }
    throw error;
  }
}

export function quotaNoticeText(kind: QuotaNoticeKind, language: string = "zh-CN"): string {
  if (kind === "daily") {
    return translate(
      "上次请求提示：今日额度可能已用完；等待太平洋时间午夜重置，或到 Google AI Studio 查看套餐与账单。",
      undefined,
      language,
    );
  }
  if (kind === "rate") {
    return translate("上次请求提示：请求频率已达上限，请稍等片刻再试。", undefined, language);
  }
  return translate("上次请求提示：请求过多或额度受限，请稍后再试。", undefined, language);
}
