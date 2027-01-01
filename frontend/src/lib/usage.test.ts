import { describe, expect, it, vi } from "vitest";
import { memoryStorage } from "../test/memoryStorage";
import { ApiClientError } from "./api";
import {
  USAGE_STORAGE_KEY,
  classifyQuotaMessage,
  clearQuotaNotice,
  loadDailyUsage,
  pacificDayKey,
  quotaNoticeText,
  recordAiRequest,
  recordQuotaNotice,
  trackAiUsage,
} from "./usage";

const VALID_KEY = "AIzaSyTestKey_0123456789abcdef";
const AQ_KEY = "AQ.Ab8RN6FakeKey_0123456789abcdefghijklmnopqrstuvwxyz";
const DAILY_MESSAGE =
  "你的 Gemini 密钥今日额度已用完，请等待配额重置，或在 Google AI Studio 检查套餐与账单设置。";

describe("pacificDayKey", () => {
  it("uses Pacific Time midnight in both standard time and daylight saving time", () => {
    expect(pacificDayKey(new Date("2027-01-01T07:59:59Z"))).toBe("2026-12-31");
    expect(pacificDayKey(new Date("2027-01-01T08:00:00Z"))).toBe("2027-01-01");
    expect(pacificDayKey(new Date("2027-07-01T06:59:59Z"))).toBe("2027-06-30");
    expect(pacificDayKey(new Date("2027-07-01T07:00:00Z"))).toBe("2027-07-01");
  });
});

describe("daily usage storage", () => {
  it("returns a fresh zero count for missing, corrupted or previous-day data", () => {
    const now = new Date("2027-01-01T12:00:00Z");
    const expected = { day: "2027-01-01", count: 0 };

    expect(loadDailyUsage(null, now)).toEqual(expected);
    expect(loadDailyUsage(memoryStorage(), now)).toEqual(expected);
    expect(loadDailyUsage(memoryStorage({ [USAGE_STORAGE_KEY]: "{bad" }), now)).toEqual(expected);
    expect(
      loadDailyUsage(memoryStorage({ [USAGE_STORAGE_KEY]: JSON.stringify({ day: "2026-12-31", count: 9 }) }), now),
    ).toEqual(expected);
  });

  it("sanitizes stored counts and quota notices", () => {
    const now = new Date("2027-01-01T12:00:00Z");
    const valid = memoryStorage({
      [USAGE_STORAGE_KEY]: JSON.stringify({
        day: "2027-01-01",
        count: 3.9,
        quotaNotice: { kind: "daily", recordedAt: 123 },
      }),
    });
    expect(loadDailyUsage(valid, now)).toEqual({
      day: "2027-01-01",
      count: 3,
      quotaNotice: { kind: "daily", recordedAt: 123 },
    });

    const invalid = memoryStorage({
      [USAGE_STORAGE_KEY]: JSON.stringify({
        day: "2027-01-01",
        count: -5,
        quotaNotice: { kind: "bogus", recordedAt: 0 },
      }),
    });
    expect(loadDailyUsage(invalid, now)).toEqual({ day: "2027-01-01", count: 0 });
  });

  it("increments within the same Pacific day and resets after Pacific midnight", () => {
    const storage = memoryStorage();
    const beforeMidnight = new Date("2027-01-01T07:30:00Z"); // Dec 31, 23:30 PST
    expect(recordAiRequest({ storage, now: beforeMidnight }).count).toBe(1);
    expect(recordAiRequest({ storage, now: beforeMidnight }).count).toBe(2);
    expect(loadDailyUsage(storage, new Date("2027-01-01T07:59:00Z"))).toEqual({ day: "2026-12-31", count: 2 });

    const afterMidnight = new Date("2027-01-01T08:00:00Z");
    expect(loadDailyUsage(storage, afterMidnight)).toEqual({ day: "2027-01-01", count: 0 });
    expect(recordAiRequest({ storage, now: afterMidnight }).count).toBe(1);
  });
});

describe("quota notices", () => {
  it("classifies Worker quota messages without storing message text", () => {
    expect(classifyQuotaMessage(DAILY_MESSAGE)).toBe("daily");
    expect(classifyQuotaMessage("Gemini 密钥的请求频率已达上限，请稍后再试。")).toBe("rate");
    expect(classifyQuotaMessage("操作太频繁了，请稍等片刻再试。")).toBe("rate");
    expect(classifyQuotaMessage("你的 Gemini 密钥请求过多或额度已用完，请稍后再试。")).toBe("unknown");
  });

  it("records a quota hint alongside the count and clears it after a successful request", () => {
    const storage = memoryStorage();
    const now = new Date("2027-01-05T12:00:00Z");
    recordAiRequest({ storage, now });

    const withNotice = recordQuotaNotice(DAILY_MESSAGE, { storage, now });
    expect(withNotice.count).toBe(1);
    expect(withNotice.quotaNotice).toEqual({ kind: "daily", recordedAt: now.getTime() });
    expect(loadDailyUsage(storage, now).quotaNotice?.kind).toBe("daily");
    expect(storage.getItem(USAGE_STORAGE_KEY)).not.toContain("今日额度");

    const cleared = clearQuotaNotice({ storage, now });
    expect(cleared).toEqual({ day: "2027-01-05", count: 1 });
    expect(JSON.parse(storage.getItem(USAGE_STORAGE_KEY) ?? "{}")).toEqual({ day: "2027-01-05", count: 1 });
  });

  it("explains each notice kind and when quotas reset", () => {
    expect(quotaNoticeText("daily")).toContain("今日额度可能已用完");
    expect(quotaNoticeText("daily")).toContain("太平洋时间午夜");
    expect(quotaNoticeText("rate")).toContain("请求频率已达上限");
    expect(quotaNoticeText("unknown")).toContain("请求过多或额度受限");
  });

  it("explains each notice kind in English when requested", () => {
    expect(quotaNoticeText("daily", "en")).toContain("today's quota may be used up");
    expect(quotaNoticeText("daily", "en")).toContain("Pacific Time");
    expect(quotaNoticeText("rate", "en")).toContain("request rate limit reached");
    expect(quotaNoticeText("unknown", "en")).toContain("too many requests or quota restricted");
  });
});

describe("trackAiUsage", () => {
  it("counts requests with a valid key, ignores unusable keys, and tracks quota failures", async () => {
    const storage = memoryStorage();
    const now = new Date("2027-01-06T20:00:00Z");
    const options = { storage, now };
    const task = vi.fn(async () => "ok");

    await expect(trackAiUsage("", task, options)).resolves.toBe("ok");
    await expect(trackAiUsage("too short", task, options)).resolves.toBe("ok");
    expect(loadDailyUsage(storage, now).count).toBe(0);

    await expect(trackAiUsage(VALID_KEY, task, options)).resolves.toBe("ok");
    await expect(trackAiUsage(AQ_KEY, task, options)).resolves.toBe("ok");
    expect(loadDailyUsage(storage, now)).toEqual({ day: "2027-01-06", count: 2 });

    recordQuotaNotice(DAILY_MESSAGE, options);
    await expect(trackAiUsage(VALID_KEY, task, options)).resolves.toBe("ok");
    expect(loadDailyUsage(storage, now)).toEqual({ day: "2027-01-06", count: 3 });

    const quotaError = new ApiClientError("QUOTA_EXCEEDED", DAILY_MESSAGE, {
      status: 429,
      retryAfterSeconds: 60,
    });
    await expect(
      trackAiUsage(
        VALID_KEY,
        async () => {
          throw quotaError;
        },
        options,
      ),
    ).rejects.toBe(quotaError);
    expect(loadDailyUsage(storage, now).count).toBe(4);
    expect(loadDailyUsage(storage, now).quotaNotice?.kind).toBe("daily");

    const rateError = new ApiClientError("RATE_LIMITED", "Gemini 密钥的请求频率已达上限，请稍后再试。", {
      status: 429,
    });
    await expect(
      trackAiUsage(
        VALID_KEY,
        async () => {
          throw rateError;
        },
        options,
      ),
    ).rejects.toBe(rateError);
    expect(loadDailyUsage(storage, now).quotaNotice?.kind).toBe("rate");

    const networkError = new ApiClientError("NETWORK_ERROR", "网络连接失败，请检查网络后重试。");
    await expect(
      trackAiUsage(
        VALID_KEY,
        async () => {
          throw networkError;
        },
        options,
      ),
    ).rejects.toBe(networkError);
    expect(loadDailyUsage(storage, now).count).toBe(6);
    expect(loadDailyUsage(storage, now).quotaNotice?.kind).toBe("rate");
  });
});
