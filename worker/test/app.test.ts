import type { AnalysisResult, FollowupResult, StaffMessageResult } from "@look-understand/shared";
import { API_KEY_HEADER } from "@look-understand/shared";
import { describe, expect, it, vi } from "vitest";
import { createApp } from "../src/app";
import { VisionProviderError } from "../src/ai/errors";
import type { VisionProvider } from "../src/ai/VisionProvider";
import {
  SAMPLE_AI_ANALYSIS,
  SAMPLE_ANALYSIS_RESULT,
  TEST_API_KEY,
  TEST_AQ_API_KEY,
  TEST_INVALID_API_KEY,
  VALID_JPEG_DATA_URL,
  apiKeyHeaders,
  authGet,
  authPost,
  createCollectingLogger,
  geminiEnvelope,
  jsonFetchResponse,
  makeAnalyzeBody,
  makeContext,
  makeContext as makeCtx,
  makeEnv,
  makeFollowupBody,
  makeJpegDataUrlOfBytes,
  makeStaffMessageBody,
  postJsonRequest,
} from "./helpers";

interface ApiErrorBody {
  ok: false;
  error: { code: string; message: string; retryAfterSeconds?: number };
}
interface ApiSuccessBody<T> {
  ok: true;
  data: T;
  meta?: { requestId?: string };
}

function createMockProvider(): {
  provider: VisionProvider;
  analyze: ReturnType<typeof vi.fn>;
  followup: ReturnType<typeof vi.fn>;
  staffMessage: ReturnType<typeof vi.fn>;
} {
  const analyze = vi.fn(async () => ({
    scene: "restaurant",
    sceneConfidence: 0.92,
    evidenceLevel: "high",
    detectedObjects: ["豚骨拉面"],
    title: "豚骨拉面",
    summary: "日式豚骨拉面。",
    sections: [{ heading: "菜品解读", content: "福冈博多风格。" }],
    language: "zh-CN",
  })) as unknown as ReturnType<typeof vi.fn>;
  const followup = vi.fn(async () => ({
    answer: "不辣。",
    language: "zh-CN",
  })) as unknown as ReturnType<typeof vi.fn>;
  const staffMessage = vi.fn(async () => ({
    languageCode: "ja-JP",
    languageName: "日语",
    localText: "ピーナッツは入っていますか？",
  })) as unknown as ReturnType<typeof vi.fn>;
  return {
    provider: { analyze, followup, staffMessage } as unknown as VisionProvider,
    analyze,
    followup,
    staffMessage,
  };
}

function jsonBody<T>(response: Response): Promise<T> {
  return response.json() as Promise<T>;
}

const quietLogger = { info: () => {}, warn: () => {}, error: () => {} };

describe("GET /api/health", () => {
  it("reports ok status and time without any server key state", async () => {
    const app = createApp({ now: () => Date.UTC(2027, 0, 1, 12, 0, 0) });
    const res = await app.request("https://api.test/api/health", {}, {});
    expect(res.status).toBe(200);
    const body = await jsonBody<ApiSuccessBody<{ status: string; time: string }>>(res);
    expect(body.ok).toBe(true);
    expect(body.data).toEqual({
      status: "ok",
      time: "2027-01-01T12:00:00.000Z",
    });
    expect(body.data).not.toHaveProperty("providerConfigured");
    const headers = res.headers;
    expect(headers.get("x-content-type-options")).toBe("nosniff");
    expect(headers.get("x-request-id")).toMatch(/^[a-f0-9]{8}$/);
  });
});

describe("GET /api/config", () => {
  it("returns public configuration without secrets or app-level quotas", async () => {
    const app = createApp();
    const res = await app.request(
      "https://api.test/api/config",
      {},
      makeEnv({ GEMINI_MODEL: "gemini-custom" }),
    );
    expect(res.status).toBe(200);
    expect(res.headers.get("cache-control")).toBe("no-store");
    const body = await jsonBody<ApiSuccessBody<Record<string, unknown>>>(res);
    expect(body.ok).toBe(true);
    expect(body.data.appName).toBe("Look & Understand");
    expect(body.data.defaultTargetLanguage).toBe("zh-CN");
    expect(body.data.maxImages).toBe(4);
    expect(body.data.dailyRequestLimit).toBeUndefined();
    expect(body.data.targetLanguages).toEqual([
      { code: "zh-CN", label: "简体中文" },
      { code: "en", label: "English" },
    ]);
    expect(body.data.aiDisclosure).toBeTruthy();
    expect(body.data).not.toHaveProperty("geminiApiKey");
    expect(body.data).not.toHaveProperty("providerConfigured");
    expect(JSON.stringify(body)).not.toContain("gemini-custom");
  });
});

describe("CORS", () => {
  it("answers preflight for allowed origins and allows the API key header", async () => {
    const app = createApp();
    const allowed = await app.request(
      "https://api.test/api/analyze",
      {
        method: "OPTIONS",
        headers: {
          origin: "http://localhost:5173",
          "access-control-request-method": "POST",
          "access-control-request-headers": "content-type, x-gemini-api-key",
        },
      },
      makeEnv(),
    );
    expect(allowed.status).toBe(204);
    expect(allowed.headers.get("access-control-allow-origin")).toBe("http://localhost:5173");
    expect(allowed.headers.get("access-control-allow-methods")).toContain("POST");
    const allowedHeaders = allowed.headers.get("access-control-allow-headers") ?? "";
    expect(allowedHeaders).toContain("content-type");
    expect(allowedHeaders.toLowerCase()).toContain(API_KEY_HEADER);

    const denied = await app.request(
      "https://api.test/api/analyze",
      {
        method: "OPTIONS",
        headers: { origin: "https://evil.example.com", "access-control-request-method": "POST" },
      },
      makeEnv(),
    );
    expect(denied.status).toBe(204);
    expect(denied.headers.get("access-control-allow-origin")).toBeNull();
    expect(denied.headers.get("access-control-allow-headers")).toBeNull();
  });

  it("adds CORS headers to normal responses for allowed origins", async () => {
    const app = createApp({ createProvider: () => createMockProvider().provider });
    const res = await app.request(
      authPost("/api/analyze", makeAnalyzeBody(), { origin: "http://localhost:5173" }),
      undefined,
      makeEnv(),
    );
    expect(res.status).toBe(200);
    expect(res.headers.get("access-control-allow-origin")).toBe("http://localhost:5173");
    expect(res.headers.get("vary")).toContain("Origin");

    const denied = await app.request(
      new Request("https://api.test/api/health", { headers: { origin: "https://evil.example.com" } }),
      undefined,
      makeEnv(),
    );
    expect(denied.headers.get("access-control-allow-origin")).toBeNull();
  });

  it("honours ALLOWED_ORIGINS overrides and wildcard", async () => {
    const app = createApp();
    const custom = await app.request(
      "https://api.test/api/health",
      { headers: { origin: "https://app.example.com" } },
      makeEnv({ ALLOWED_ORIGINS: "https://app.example.com" }),
    );
    expect(custom.headers.get("access-control-allow-origin")).toBe("https://app.example.com");

    const wildcard = await app.request(
      "https://api.test/api/health",
      { headers: { origin: "https://anything.example.com" } },
      makeEnv({ ALLOWED_ORIGINS: "*" }),
    );
    expect(wildcard.headers.get("access-control-allow-origin")).toBe("*");
  });
});

describe("unknown routes and errors", () => {
  it("returns a Chinese NOT_FOUND envelope for unknown routes", async () => {
    const app = createApp();
    const res = await app.request("https://api.test/api/nope", {}, makeEnv());
    expect(res.status).toBe(404);
    const body = await jsonBody<ApiErrorBody>(res);
    expect(body).toEqual({
      ok: false,
      error: { code: "NOT_FOUND", message: "接口不存在。" },
    });
  });

  it("returns INTERNAL without leaking details when the provider throws unexpectedly", async () => {
    const { logger, text } = createCollectingLogger();
    const provider = {
      analyze: async () => {
        throw new Error(`kaboom with secret internals ${TEST_API_KEY}`);
      },
      followup: async () => ({ answer: "x", language: "zh-CN" }),
      staffMessage: async () => ({ languageCode: "en-US", languageName: "英语", localText: "x" }),
    } satisfies VisionProvider;
    const app = createApp({ logger, createProvider: () => provider });
    const res = await app.request(authPost("/api/analyze", makeAnalyzeBody()), undefined, makeEnv());
    expect(res.status).toBe(500);
    const raw = await res.text();
    expect(raw).not.toContain("kaboom");
    expect(raw).not.toContain(TEST_API_KEY);
    expect(JSON.parse(raw)).toEqual({
      ok: false,
      error: { code: "INTERNAL", message: "服务暂时不可用，请稍后重试。" },
    });
    // Unexpected exceptions are logged, but any echo of the request key is redacted.
    expect(text()).toContain("kaboom");
    expect(text()).not.toContain(TEST_API_KEY);
    expect(text()).toContain("[redacted]");
  });
});

describe("POST /api/analyze", () => {
  it("returns API_KEY_REQUIRED when the personal key header is missing or blank", async () => {
    const analyze = vi.fn();
    const app = createApp({
      logger: quietLogger,
      createProvider: () => ({ analyze, followup: vi.fn() }) as unknown as VisionProvider,
    });
    const requests = [
      postJsonRequest("/api/analyze", makeAnalyzeBody()),
      new Request("https://api.test/api/analyze", {
        method: "POST",
        headers: { "content-type": "application/json", [API_KEY_HEADER]: "   " },
        body: JSON.stringify(makeAnalyzeBody()),
      }),
    ];
    for (const request of requests) {
      const res = await app.request(request, undefined, {});
      expect(res.status).toBe(401);
      const body = await jsonBody<ApiErrorBody>(res);
      expect(body.ok).toBe(false);
      expect(body.error.code).toBe("API_KEY_REQUIRED");
      expect(body.error.message).toContain("设置");
    }
    expect(analyze).not.toHaveBeenCalled();
  });

  it("returns API_KEY_INVALID for malformed keys without calling the provider or Gemini", async () => {
    const analyze = vi.fn();
    const fetchImpl = vi.fn();
    const app = createApp({
      logger: quietLogger,
      fetchImpl: fetchImpl as unknown as typeof fetch,
      createProvider: () => ({ analyze, followup: vi.fn() }) as unknown as VisionProvider,
    });
    for (const key of [
      "short",
      TEST_INVALID_API_KEY,
      "A".repeat(201),
      `${TEST_API_KEY}!`,
      "AQ. has spaces 012345678901234567890",
      `${TEST_AQ_API_KEY.slice(0, 20)}*${TEST_AQ_API_KEY.slice(21)}`,
      `AQ.${"A".repeat(198)}`,
    ]) {
      const res = await app.request(
        postJsonRequest("/api/analyze", makeAnalyzeBody(), { [API_KEY_HEADER]: key }),
        undefined,
        makeEnv(),
      );
      expect(res.status).toBe(401);
      const body = await jsonBody<ApiErrorBody>(res);
      expect(body.error.code).toBe("API_KEY_INVALID");
      expect(body.error.message).toContain("API 密钥");
    }
    expect(analyze).not.toHaveBeenCalled();
    expect(fetchImpl).not.toHaveBeenCalled();
  });

  it("accepts new-format AQ. keys and forwards them only in the upstream key header", async () => {
    let captured: { url: string; headers: Record<string, string>; body: string } | undefined;
    const fetchImpl = (async (input: RequestInfo | URL, init?: RequestInit) => {
      captured = {
        url: String(input),
        headers: { ...(init?.headers as Record<string, string>) },
        body: String(init?.body),
      };
      return jsonFetchResponse(geminiEnvelope(SAMPLE_AI_ANALYSIS));
    }) as typeof fetch;
    const { logger, text } = createCollectingLogger();
    const app = createApp({ fetchImpl, logger });
    const res = await app.request(
      postJsonRequest("/api/analyze", makeAnalyzeBody(), { [API_KEY_HEADER]: TEST_AQ_API_KEY }),
      undefined,
      makeEnv(),
    );
    expect(res.status).toBe(200);
    const raw = await res.text();
    expect(raw).not.toContain(TEST_AQ_API_KEY);
    expect(captured?.headers["x-goog-api-key"]).toBe(TEST_AQ_API_KEY);
    expect(captured?.url).not.toContain(TEST_AQ_API_KEY);
    expect(captured?.url).not.toContain("Ab8RN6");
    expect(captured?.body).not.toContain(TEST_AQ_API_KEY);
    expect(captured?.body).not.toContain("Ab8RN6");
    expect(text()).not.toContain(TEST_AQ_API_KEY);
    expect(text()).not.toContain("Ab8RN6");
  });

  it("builds a fresh provider per request with that request's key and never echoes it", async () => {
    const keys: string[] = [];
    const { provider, analyze } = createMockProvider();
    const { logger, text } = createCollectingLogger();
    const app = createApp({
      logger,
      createProvider: (_config, apiKey) => {
        keys.push(apiKey);
        return provider;
      },
    });
    const otherKey = "AIzaSyOtherKey_9876543210zyxw";
    const first = await app.request(
      postJsonRequest("/api/analyze", makeAnalyzeBody(), apiKeyHeaders()),
      undefined,
      makeEnv(),
    );
    expect(first.status).toBe(200);
    expect(await first.clone().text()).not.toContain(TEST_API_KEY);

    const second = await app.request(
      postJsonRequest("/api/followup", makeFollowupBody(), { [API_KEY_HEADER]: otherKey }),
      undefined,
      makeEnv(),
    );
    expect(second.status).toBe(200);
    expect(await second.clone().text()).not.toContain(otherKey);
    expect(keys).toEqual([TEST_API_KEY, otherKey]);
    expect(analyze).toHaveBeenCalledTimes(1);
    expect(text()).not.toContain(TEST_API_KEY);
    expect(text()).not.toContain(otherKey);
  });

  it("validates request bodies before calling the provider", async () => {
    const { provider, analyze } = createMockProvider();
    const { logger } = createCollectingLogger();
    const app = createApp({ logger, createProvider: () => provider });

    const cases: Array<[Request, number, string]> = [
      [authPost("/api/analyze", "{not json"), 400, "INVALID_REQUEST"],
      [authPost("/api/analyze", {}), 400, "INVALID_REQUEST"],
      [authPost("/api/analyze", makeAnalyzeBody({ images: ["data:image/gif;base64," + "A".repeat(100)] })), 400, "INVALID_IMAGE"],
      [authPost("/api/analyze", makeAnalyzeBody({ images: ["data:image/png;base64,AAAA"] })), 400, "INVALID_IMAGE"],
      [authPost("/api/analyze", makeAnalyzeBody({ images: [VALID_JPEG_DATA_URL, "data:image/png;base64,AAAA"] })), 400, "INVALID_IMAGE"],
      [authPost("/api/analyze", makeAnalyzeBody({ context: { targetLanguage: "zh-CN" } })), 400, "INVALID_REQUEST"],
      [authPost("/api/analyze", makeAnalyzeBody({ images: [] })), 400, "INVALID_REQUEST"],
      [authPost("/api/analyze", makeAnalyzeBody({ images: Array.from({ length: 5 }, () => VALID_JPEG_DATA_URL) })), 400, "INVALID_REQUEST"],
    ];
    for (const [request, status, code] of cases) {
      const res = await app.request(request, undefined, makeEnv());
      expect(res.status).toBe(status);
      const body = await jsonBody<ApiErrorBody>(res);
      expect(body.ok).toBe(false);
      expect(body.error.code).toBe(code);
    }
    expect(analyze).not.toHaveBeenCalled();
  });

  it("rejects images above the configured byte limit with IMAGE_TOO_LARGE", async () => {
    const { provider, analyze } = createMockProvider();
    const app = createApp({ createProvider: () => provider });
    // Config clamps MAX_IMAGE_BYTES to a minimum of 50,000 bytes; use a 60,000-byte JPEG.
    const largeImage = makeJpegDataUrlOfBytes(60_000);
    const res = await app.request(
      authPost("/api/analyze", makeAnalyzeBody({ images: [largeImage] })),
      undefined,
      makeEnv({ MAX_IMAGE_BYTES: "50000" }),
    );
    expect(res.status).toBe(413);
    const body = await jsonBody<ApiErrorBody>(res);
    expect(body.error.code).toBe("IMAGE_TOO_LARGE");
    expect(analyze).not.toHaveBeenCalled();

    // Raising the limit lets the same image through.
    const allowed = await app.request(
      authPost("/api/analyze", makeAnalyzeBody({ images: [largeImage] })),
      undefined,
      makeEnv({ MAX_IMAGE_BYTES: "200000" }),
    );
    expect(allowed.status).toBe(200);
  });

  it("rejects oversized bodies before parsing", async () => {
    const { provider } = createMockProvider();
    const app = createApp({ createProvider: () => provider });
    const huge = "x".repeat(20 * 1024 * 1024 + 10);
    const res = await app.request(authPost("/api/analyze", huge), undefined, makeEnv());
    expect(res.status).toBe(413);
    const body = await jsonBody<ApiErrorBody>(res);
    expect(body.error.code).toBe("PAYLOAD_TOO_LARGE");
  });

  it("runs the provider and returns an ok envelope with only a requestId in meta", async () => {
    const { provider, analyze } = createMockProvider();
    const app = createApp({ createProvider: () => provider });
    const context = makeContext();
    const res = await app.request(authPost("/api/analyze", makeAnalyzeBody({ context })), undefined, makeEnv());
    expect(res.status).toBe(200);
    const body = await jsonBody<ApiSuccessBody<AnalysisResult>>(res);
    expect(body.ok).toBe(true);
    expect(body.data.title).toBe("豚骨拉面");
    expect(body.data.language).toBe("zh-CN");
    expect(body.meta?.requestId).toMatch(/^[a-f0-9]{8}$/);
    expect(body.meta).not.toHaveProperty("remainingDaily");
    expect(analyze).toHaveBeenCalledTimes(1);
    const arg = (analyze.mock.calls[0] as unknown[])[0] as {
      images: string[];
      language: string;
      context: { targetLanguage: string };
    };
    expect(arg.images).toEqual([VALID_JPEG_DATA_URL]);
    expect(arg.language).toBe("zh-CN");
    expect(arg.context.targetLanguage).toBe("zh-CN");
  });

  it("accepts multiple images, a legacy single image field, and validates every image", async () => {
    const { provider, analyze } = createMockProvider();
    const app = createApp({ logger: quietLogger, createProvider: () => provider });

    const twoImages = [VALID_JPEG_DATA_URL, VALID_JPEG_DATA_URL];
    const res = await app.request(
      authPost("/api/analyze", makeAnalyzeBody({ images: twoImages })),
      undefined,
      makeEnv(),
    );
    expect(res.status).toBe(200);
    const arg = (analyze.mock.calls[0] as unknown[])[0] as { images: string[] };
    expect(arg.images).toEqual(twoImages);

    const legacy = await app.request(
      authPost("/api/analyze", { image: VALID_JPEG_DATA_URL, context: makeContext() }),
      undefined,
      makeEnv(),
    );
    expect(legacy.status).toBe(200);
    const legacyArg = (analyze.mock.calls[1] as unknown[])[0] as { images: string[] };
    expect(legacyArg.images).toEqual([VALID_JPEG_DATA_URL]);
  });

  it("maps VisionProviderError codes to HTTP statuses and preserves retryAfterSeconds", async () => {
    const cases: Array<[InstanceType<typeof VisionProviderError>, number, string]> = [
      [new VisionProviderError("IMAGE_UNCLEAR", "看不清"), 422, "IMAGE_UNCLEAR"],
      [new VisionProviderError("AI_BLOCKED", "被拦截"), 422, "AI_BLOCKED"],
      [new VisionProviderError("QUOTA_EXCEEDED", "额度用完", { retryAfterSeconds: 30 }), 429, "QUOTA_EXCEEDED"],
      [new VisionProviderError("API_KEY_INVALID", "密钥无效"), 401, "API_KEY_INVALID"],
      [new VisionProviderError("AI_UNAVAILABLE", "不可用"), 502, "AI_UNAVAILABLE"],
      [new VisionProviderError("AI_TIMEOUT", "超时"), 504, "AI_TIMEOUT"],
      [new VisionProviderError("AI_INVALID_RESPONSE", "无效"), 502, "AI_INVALID_RESPONSE"],
    ];
    for (const [error, status, code] of cases) {
      const provider = {
        analyze: async () => {
          throw error;
        },
        followup: async () => ({ answer: "x", language: "zh-CN" }),
        staffMessage: async () => ({ languageCode: "en-US", languageName: "英语", localText: "x" }),
      } satisfies VisionProvider;
      const app = createApp({ logger: quietLogger, createProvider: () => provider });
      const res = await app.request(authPost("/api/analyze", makeAnalyzeBody()), undefined, makeEnv());
      expect(res.status).toBe(status);
      const body = await jsonBody<ApiErrorBody>(res);
      expect(body.ok).toBe(false);
      expect(body.error.code).toBe(code);
      expect(body.error.message).toBe(error.message);
      if (code === "QUOTA_EXCEEDED") {
        expect(body.error.retryAfterSeconds).toBe(30);
        expect(res.headers.get("retry-after")).toBe("30");
      }
    }
  });
  it("works end-to-end with GeminiVisionProvider and forwards the user's key upstream", async () => {
    let captured: { url: string; headers: Record<string, string>; body: string } | undefined;
    const fetchImpl = (async (input: RequestInfo | URL, init?: RequestInit) => {
      captured = {
        url: String(input),
        headers: { ...(init?.headers as Record<string, string>) },
        body: String(init?.body),
      };
      return jsonFetchResponse(geminiEnvelope(SAMPLE_AI_ANALYSIS));
    }) as typeof fetch;
    const app = createApp({ fetchImpl, logger: quietLogger });
    const res = await app.request(authPost("/api/analyze", makeAnalyzeBody()), undefined, makeEnv());
    expect(res.status).toBe(200);
    const body = await jsonBody<ApiSuccessBody<AnalysisResult>>(res);
    expect(body.data.scene).toBe("restaurant");
    expect(body.data.title).toBe("豚骨拉面");
    expect(body.data.warnings).toBeUndefined();
    expect(body.data.language).toBe("zh-CN");
    expect(captured?.url).toContain("/v1beta/models/gemini-test-model:generateContent");
    expect(captured?.url).not.toContain(TEST_API_KEY);
    expect(captured?.headers["x-goog-api-key"]).toBe(TEST_API_KEY);
    expect(captured?.body).not.toContain(TEST_API_KEY);
    // Original GPS coordinates must never be sent (context schema has no coordinates).
    expect(captured?.body).not.toContain("latitude");
    expect(captured?.body).not.toContain("longitude");
  });

  it("falls back to GEMINI_FALLBACK_MODELS when the primary model is overloaded", async () => {
    const calls: Array<{ url: string; headers: Record<string, string> }> = [];
    const fetchImpl = (async (input: RequestInfo | URL, init?: RequestInit) => {
      calls.push({ url: String(input), headers: { ...(init?.headers as Record<string, string>) } });
      if (String(input).includes("gemini-primary")) {
        return jsonFetchResponse(
          { error: { code: 503, message: "high demand", status: "UNAVAILABLE" } },
          503,
        );
      }
      return jsonFetchResponse(geminiEnvelope(SAMPLE_AI_ANALYSIS));
    }) as typeof fetch;
    const app = createApp({ fetchImpl, logger: quietLogger, sleep: async () => undefined });
    const res = await app.request(
      authPost("/api/analyze", makeAnalyzeBody()),
      undefined,
      makeEnv({ GEMINI_MODEL: "gemini-primary", GEMINI_FALLBACK_MODELS: "gemini-backup" }),
    );
    expect(res.status).toBe(200);
    const body = await jsonBody<ApiSuccessBody<AnalysisResult>>(res);
    expect(body.data.title).toBe("豚骨拉面");
    expect(calls.map((call) => call.url.split("/models/")[1])).toEqual([
      "gemini-primary:generateContent",
      "gemini-primary:generateContent",
      "gemini-backup:generateContent",
    ]);
    for (const call of calls) {
      expect(call.headers["x-goog-api-key"]).toBe(TEST_API_KEY);
      expect(call.url).not.toContain(TEST_API_KEY);
    }
  });

  it("falls back to GEMINI_FALLBACK_MODELS when the primary model is rate-limited (429)", async () => {
    const calls: string[] = [];
    const fetchImpl = (async (input: RequestInfo | URL) => {
      calls.push(String(input));
      if (String(input).includes("gemini-primary")) {
        return jsonFetchResponse(
          {
            error: {
              code: 429,
              message: "You exceeded your current quota",
              status: "RESOURCE_EXHAUSTED",
              details: [
                {
                  "@type": "type.googleapis.com/google.rpc.QuotaFailure",
                  violations: [{ quotaId: "GenerateRequestsPerDayPerProjectPerModel-FreeTier" }],
                },
              ],
            },
          },
          429,
        );
      }
      return jsonFetchResponse(geminiEnvelope(SAMPLE_AI_ANALYSIS));
    }) as typeof fetch;
    const app = createApp({ fetchImpl, logger: quietLogger, sleep: async () => undefined });
    const res = await app.request(
      authPost("/api/analyze", makeAnalyzeBody()),
      undefined,
      makeEnv({ GEMINI_MODEL: "gemini-primary", GEMINI_FALLBACK_MODELS: "gemini-backup" }),
    );
    expect(res.status).toBe(200);
    const body = await jsonBody<ApiSuccessBody<AnalysisResult>>(res);
    expect(body.data.title).toBe("豚骨拉面");
    expect(calls.map((url) => url.split("/models/")[1])).toEqual([
      "gemini-primary:generateContent",
      "gemini-backup:generateContent",
    ]);
  });

  it("tries the GEMINI_FALLBACK_MODELS list in order until a model succeeds", async () => {
    const calls: string[] = [];
    const fetchImpl = (async (input: RequestInfo | URL) => {
      const url = String(input);
      calls.push(url);
      if (url.includes("gemini-primary") || url.includes("gemini-backup-1")) {
        return jsonFetchResponse(
          {
            error: {
              code: 429,
              message: "You exceeded your current quota",
              status: "RESOURCE_EXHAUSTED",
            },
          },
          429,
        );
      }
      return jsonFetchResponse(geminiEnvelope(SAMPLE_AI_ANALYSIS));
    }) as typeof fetch;
    const app = createApp({ fetchImpl, logger: quietLogger, sleep: async () => undefined });
    const res = await app.request(
      authPost("/api/analyze", makeAnalyzeBody()),
      undefined,
      makeEnv({
        GEMINI_MODEL: "gemini-primary",
        GEMINI_FALLBACK_MODELS: "gemini-backup-1,gemini-backup-2",
      }),
    );
    expect(res.status).toBe(200);
    const body = await jsonBody<ApiSuccessBody<AnalysisResult>>(res);
    expect(body.data.title).toBe("豚骨拉面");
    expect(calls.map((url) => url.split("/models/")[1])).toEqual([
      "gemini-primary:generateContent",
      "gemini-backup-1:generateContent",
      "gemini-backup-2:generateContent",
    ]);
    for (const url of calls) {
      expect(url).not.toContain(TEST_API_KEY);
    }
  });

  it("returns 502 with a busy message when primary and fallback are both overloaded", async () => {
    const fetchImpl = (async () =>
      jsonFetchResponse(
        { error: { code: 503, message: "high demand", status: "UNAVAILABLE" } },
        503,
      )) as typeof fetch;
    const app = createApp({ fetchImpl, logger: quietLogger, sleep: async () => undefined });
    const res = await app.request(
      authPost("/api/analyze", makeAnalyzeBody()),
      undefined,
      makeEnv({ GEMINI_MODEL: "gemini-primary", GEMINI_FALLBACK_MODELS: "gemini-backup" }),
    );
    expect(res.status).toBe(502);
    const body = await jsonBody<ApiErrorBody>(res);
    expect(body.ok).toBe(false);
    expect(body.error.code).toBe("AI_UNAVAILABLE");
    expect(body.error.message).toBe("AI 服务当前繁忙，请稍后重试。");
  });

  it("never logs images, questions, AI content or the API key", async () => {
    const { provider } = createMockProvider();
    const { logger, text } = createCollectingLogger();
    const app = createApp({ logger, createProvider: () => provider });
    const res = await app.request(
      authPost(
        "/api/analyze",
        makeAnalyzeBody({ context: makeCtx({ location: { country: "日本", region: "秘密地区", source: "gps" } }) }),
      ),
      undefined,
      makeEnv(),
    );
    expect(res.status).toBe(200);
    await res.text();
    const logs = text();
    expect(logs).not.toContain(VALID_JPEG_DATA_URL);
    expect(logs).not.toContain("data:image");
    expect(logs).not.toContain("秘密地区");
    expect(logs).not.toContain("豚骨");
    expect(logs).not.toContain(TEST_API_KEY);
    expect(logs).toContain('"route":"/api/analyze"');
    expect(logs).toContain('"status":200');
  });

  it("never logs or returns the API key when Gemini rejects it (even if upstream echoes it)", async () => {
    const { logger, text } = createCollectingLogger();
    const fetchImpl = (async () =>
      jsonFetchResponse(
        {
          error: {
            code: 400,
            message: `API key not valid: ${TEST_API_KEY}`,
            status: "INVALID_ARGUMENT",
            details: [{ reason: "API_KEY_INVALID" }],
          },
        },
        400,
      )) as typeof fetch;
    const app = createApp({ fetchImpl, logger });
    const res = await app.request(authPost("/api/analyze", makeAnalyzeBody()), undefined, makeEnv());
    expect(res.status).toBe(401);
    const raw = await res.text();
    expect(raw).not.toContain(TEST_API_KEY);
    expect(JSON.parse(raw)).toMatchObject({ ok: false, error: { code: "API_KEY_INVALID" } });
    expect(text()).not.toContain(TEST_API_KEY);
    expect(text()).not.toContain("data:image");
    expect(text()).toContain("API_KEY_INVALID");
    expect(text()).toContain("[redacted]");
  });
});

describe("client rate limiting", () => {
  it("limits each client per minute across AI routes and shares the budget with verify-key", async () => {
    const now = Date.UTC(2027, 0, 1, 12, 0, 20);
    const { provider } = createMockProvider();
    const fetchImpl = (async () => jsonFetchResponse({ name: "models/gemini-test-model" })) as typeof fetch;
    const app = createApp({
      now: () => now,
      fetchImpl,
      logger: quietLogger,
      createProvider: () => provider,
    });
    const env = makeEnv({ CLIENT_RATE_LIMIT_PER_MINUTE: "2" });
    const client = { "cf-connecting-ip": "203.0.113.7" };

    const first = await app.request(
      postJsonRequest("/api/analyze", makeAnalyzeBody(), apiKeyHeaders(client)),
      undefined,
      env,
    );
    expect(first.status).toBe(200);
    const second = await app.request(authGet("/api/verify-key", client), undefined, env);
    expect(second.status).toBe(200);

    const blocked = await app.request(
      authPost("/api/followup", makeFollowupBody(), client),
      undefined,
      env,
    );
    expect(blocked.status).toBe(429);
    const body = await jsonBody<ApiErrorBody>(blocked);
    expect(body.error.code).toBe("RATE_LIMITED");
    expect(body.error.retryAfterSeconds).toBe(40);
    expect(blocked.headers.get("retry-after")).toBe("40");

    // Another client has its own independent budget.
    const otherClient = await app.request(
      authGet("/api/verify-key", { "cf-connecting-ip": "203.0.113.8" }),
      undefined,
      env,
    );
    expect(otherClient.status).toBe(200);
  });

  it("does not charge the client budget for requests missing an API key", async () => {
    const now = Date.UTC(2027, 0, 1, 12, 0, 20);
    const app = createApp({
      now: () => now,
      logger: quietLogger,
      createProvider: () => createMockProvider().provider,
    });
    const env = makeEnv({ CLIENT_RATE_LIMIT_PER_MINUTE: "1" });
    for (let i = 0; i < 3; i += 1) {
      const missing = await app.request(postJsonRequest("/api/analyze", makeAnalyzeBody()), undefined, env);
      expect(missing.status).toBe(401);
    }
    const allowed = await app.request(authPost("/api/analyze", makeAnalyzeBody()), undefined, env);
    expect(allowed.status).toBe(200);
  });
});

describe("POST /api/followup", () => {
  it("requires a personal key before doing anything else", async () => {
    const followup = vi.fn();
    const app = createApp({
      logger: quietLogger,
      createProvider: () => ({ analyze: vi.fn(), followup }) as unknown as VisionProvider,
    });
    const res = await app.request(postJsonRequest("/api/followup", makeFollowupBody()), undefined, makeEnv());
    expect(res.status).toBe(401);
    const body = await jsonBody<ApiErrorBody>(res);
    expect(body.error.code).toBe("API_KEY_REQUIRED");
    expect(followup).not.toHaveBeenCalled();
  });

  it("validates body and returns an ok envelope with only requestId meta", async () => {
    const { provider, followup } = createMockProvider();
    const app = createApp({ logger: quietLogger, createProvider: () => provider });

    const tooLong = await app.request(
      authPost("/api/followup", makeFollowupBody({ question: "问".repeat(301) })),
      undefined,
      makeEnv(),
    );
    expect(tooLong.status).toBe(400);
    expect((await jsonBody<ApiErrorBody>(tooLong)).error.code).toBe("INVALID_REQUEST");

    const empty = await app.request(
      authPost("/api/followup", makeFollowupBody({ question: "   " })),
      undefined,
      makeEnv(),
    );
    expect(empty.status).toBe(400);
    expect(followup).not.toHaveBeenCalled();

    const context = makeContext();
    const res = await app.request(
      authPost("/api/followup", makeFollowupBody({ question: "  这道菜辣吗？ ", context })),
      undefined,
      makeEnv(),
    );
    expect(res.status).toBe(200);
    const body = await jsonBody<ApiSuccessBody<FollowupResult>>(res);
    expect(body.ok).toBe(true);
    expect(body.data.answer).toContain("不辣");
    expect(body.meta?.requestId).toMatch(/^[a-f0-9]{8}$/);
    expect(body.meta).not.toHaveProperty("remainingDaily");
    expect(followup).toHaveBeenCalledTimes(1);
    const arg = (followup.mock.calls[0] as unknown[])[0] as {
      images: string[];
      question: string;
      context: { targetLanguage: string };
    };
    expect(arg.images).toEqual([VALID_JPEG_DATA_URL]);
    expect(arg.question).toBe("这道菜辣吗？");
    expect(arg.context.targetLanguage).toBe("zh-CN");

    const multi = await app.request(
      authPost(
        "/api/followup",
        makeFollowupBody({ images: [VALID_JPEG_DATA_URL, VALID_JPEG_DATA_URL] }),
      ),
      undefined,
      makeEnv(),
    );
    expect(multi.status).toBe(200);
    const multiArg = (followup.mock.calls[1] as unknown[])[0] as { images: string[] };
    expect(multiArg.images).toHaveLength(2);
  });

  it("maps provider errors and redacts the key from logs", async () => {
    const { logger, text } = createCollectingLogger();
    const provider = {
      analyze: vi.fn(),
      followup: async () => {
        throw new VisionProviderError("API_KEY_INVALID", "密钥无效", {
          upstreamDetail: `upstream echoed ${TEST_API_KEY}`,
        });
      },
    } as unknown as VisionProvider;
    const app = createApp({ logger, createProvider: () => provider });
    const res = await app.request(authPost("/api/followup", makeFollowupBody()), undefined, makeEnv());
    expect(res.status).toBe(401);
    const body = await jsonBody<ApiErrorBody>(res);
    expect(body.error.code).toBe("API_KEY_INVALID");
    expect(text()).not.toContain(TEST_API_KEY);
    expect(text()).toContain("[redacted]");
  });
});

describe("POST /api/staff-message", () => {
  it("requires a personal key and validates the message before calling the provider", async () => {
    const { provider, staffMessage } = createMockProvider();
    const app = createApp({ logger: quietLogger, createProvider: () => provider });

    const noKey = await app.request(postJsonRequest("/api/staff-message", makeStaffMessageBody()), undefined, makeEnv());
    expect(noKey.status).toBe(401);
    expect((await jsonBody<ApiErrorBody>(noKey)).error.code).toBe("API_KEY_REQUIRED");

    for (const body of [
      makeStaffMessageBody({ message: "   " }),
      makeStaffMessageBody({ message: "问".repeat(301) }),
      makeStaffMessageBody({ context: { targetLanguage: "zh-CN" } }),
      makeStaffMessageBody({ previousResult: {} }),
    ]) {
      const res = await app.request(authPost("/api/staff-message", body), undefined, makeEnv());
      expect(res.status).toBe(400);
      expect((await jsonBody<ApiErrorBody>(res)).error.code).toBe("INVALID_REQUEST");
    }
    expect(staffMessage).not.toHaveBeenCalled();
  });

  it("translates a short message and never logs the message, output or key", async () => {
    const { provider, staffMessage } = createMockProvider();
    const { logger, text } = createCollectingLogger();
    const app = createApp({ logger, createProvider: () => provider });
    const context = makeContext();
    const res = await app.request(
      authPost(
        "/api/staff-message",
        makeStaffMessageBody({ message: "  我对花生过敏，请确认这道菜不含花生。 ", context }),
      ),
      undefined,
      makeEnv(),
    );
    expect(res.status).toBe(200);
    const body = await jsonBody<ApiSuccessBody<StaffMessageResult>>(res);
    expect(body.ok).toBe(true);
    expect(body.data).toEqual({
      languageCode: "ja-JP",
      languageName: "日语",
      localText: "ピーナッツは入っていますか？",
    });
    expect(body.meta?.requestId).toMatch(/^[a-f0-9]{8}$/);
    expect(staffMessage).toHaveBeenCalledTimes(1);
    expect(staffMessage).toHaveBeenCalledWith({
      previousResult: SAMPLE_ANALYSIS_RESULT,
      message: "我对花生过敏，请确认这道菜不含花生。",
      context,
    });
    const logs = text();
    expect(logs).not.toContain("花生");
    expect(logs).not.toContain("ピーナッツ");
    expect(logs).not.toContain(TEST_API_KEY);
    expect(logs).toContain('"route":"/api/staff-message"');
    expect(logs).toContain('"messageChars":18');
  });

  it("maps provider errors and shares the client rate limit with other AI routes", async () => {
    const failing = {
      analyze: vi.fn(),
      followup: vi.fn(),
      staffMessage: vi.fn(async () => {
        throw new VisionProviderError("QUOTA_EXCEEDED", "额度用完", { retryAfterSeconds: 30 });
      }),
    } as unknown as VisionProvider;
    const app = createApp({ logger: quietLogger, createProvider: () => failing });
    const res = await app.request(authPost("/api/staff-message", makeStaffMessageBody()), undefined, makeEnv());
    expect(res.status).toBe(429);
    const body = await jsonBody<ApiErrorBody>(res);
    expect(body.error.code).toBe("QUOTA_EXCEEDED");
    expect(body.error.retryAfterSeconds).toBe(30);

    const { provider } = createMockProvider();
    const limitedApp = createApp({ logger: quietLogger, createProvider: () => provider });
    const env = makeEnv({ CLIENT_RATE_LIMIT_PER_MINUTE: "1" });
    const client = { "cf-connecting-ip": "203.0.113.9" };
    const first = await limitedApp.request(
      postJsonRequest("/api/staff-message", makeStaffMessageBody(), apiKeyHeaders(client)),
      undefined,
      env,
    );
    expect(first.status).toBe(200);
    const second = await limitedApp.request(
      postJsonRequest("/api/analyze", makeAnalyzeBody(), apiKeyHeaders(client)),
      undefined,
      env,
    );
    expect(second.status).toBe(429);
    expect((await jsonBody<ApiErrorBody>(second)).error.code).toBe("RATE_LIMITED");
  });
});

describe("GET /api/verify-key", () => {
  it("returns API_KEY_REQUIRED / API_KEY_INVALID for missing or malformed keys without calling Gemini", async () => {
    const fetchImpl = vi.fn();
    const app = createApp({ fetchImpl: fetchImpl as unknown as typeof fetch, logger: quietLogger });
    const missing = await app.request("https://api.test/api/verify-key", {}, makeEnv());
    expect(missing.status).toBe(401);
    expect((await jsonBody<ApiErrorBody>(missing)).error.code).toBe("API_KEY_REQUIRED");

    const invalid = await app.request(
      authGet("/api/verify-key", { [API_KEY_HEADER]: "bad key" }),
      undefined,
      makeEnv(),
    );
    expect(invalid.status).toBe(401);
    expect((await jsonBody<ApiErrorBody>(invalid)).error.code).toBe("API_KEY_INVALID");
    expect(fetchImpl).not.toHaveBeenCalled();
  });

  it("verifies with GET /v1beta/models/{model}, header-only key and no image tokens", async () => {
    const calls: Array<{ url: string; init: RequestInit }> = [];
    const fetchImpl = (async (input: RequestInfo | URL, init?: RequestInit) => {
      calls.push({ url: String(input), init: init ?? {} });
      return jsonFetchResponse({ name: "models/gemini-test-model" });
    }) as typeof fetch;
    const createProvider = vi.fn();
    const { logger, text } = createCollectingLogger();
    const app = createApp({ fetchImpl, logger, createProvider });
    const res = await app.request(authGet("/api/verify-key"), undefined, makeEnv());
    expect(res.status).toBe(200);
    const raw = await res.text();
    expect(raw).not.toContain(TEST_API_KEY);
    expect(JSON.parse(raw)).toEqual({ ok: true, data: { valid: true } });
    expect(createProvider).not.toHaveBeenCalled();
    expect(calls).toHaveLength(1);
    expect(calls[0]!.url).toBe(
      "https://generativelanguage.googleapis.com/v1beta/models/gemini-test-model",
    );
    expect(calls[0]!.init.method).toBe("GET");
    expect((calls[0]!.init.headers as Record<string, string>)["x-goog-api-key"]).toBe(TEST_API_KEY);
    expect(calls[0]!.init.body).toBeUndefined();
    expect(text()).not.toContain(TEST_API_KEY);
    expect(text()).toContain('"route":"/api/verify-key"');
  });

  it("verifies new-format AQ. keys (with a dot) and sends them only in the header", async () => {
    const calls: Array<{ url: string; init: RequestInit }> = [];
    const fetchImpl = (async (input: RequestInfo | URL, init?: RequestInit) => {
      calls.push({ url: String(input), init: init ?? {} });
      return jsonFetchResponse({ name: "models/gemini-test-model" });
    }) as typeof fetch;
    const { logger, text } = createCollectingLogger();
    const app = createApp({ fetchImpl, logger });
    const res = await app.request(
      authGet("/api/verify-key", { [API_KEY_HEADER]: TEST_AQ_API_KEY }),
      undefined,
      makeEnv(),
    );
    expect(res.status).toBe(200);
    const raw = await res.text();
    expect(raw).not.toContain(TEST_AQ_API_KEY);
    expect(JSON.parse(raw)).toEqual({ ok: true, data: { valid: true } });
    expect(calls).toHaveLength(1);
    expect(calls[0]!.url).not.toContain(TEST_AQ_API_KEY);
    expect(calls[0]!.url).not.toContain("Ab8RN6");
    expect((calls[0]!.init.headers as Record<string, string>)["x-goog-api-key"]).toBe(TEST_AQ_API_KEY);
    expect(calls[0]!.init.body).toBeUndefined();
    expect(text()).not.toContain(TEST_AQ_API_KEY);
    expect(text()).not.toContain("Ab8RN6");
  });

  it("maps upstream key rejection to 401 API_KEY_INVALID and never leaks the key", async () => {
    const fetchImpl = (async () =>
      jsonFetchResponse(
        {
          error: {
            code: 400,
            message: `API key not valid: ${TEST_API_KEY}`,
            status: "INVALID_ARGUMENT",
            details: [{ reason: "API_KEY_INVALID" }],
          },
        },
        400,
      )) as typeof fetch;
    const { logger, text } = createCollectingLogger();
    const app = createApp({ fetchImpl, logger });
    const res = await app.request(authGet("/api/verify-key"), undefined, makeEnv());
    expect(res.status).toBe(401);
    const raw = await res.text();
    expect(raw).not.toContain(TEST_API_KEY);
    const body = JSON.parse(raw) as ApiErrorBody;
    expect(body.error.code).toBe("API_KEY_INVALID");
    expect(body.error.message).toContain("API 密钥");
    expect(text()).not.toContain(TEST_API_KEY);
    expect(text()).toContain("[redacted]");
  });

  it("maps upstream 429 to 429 QUOTA_EXCEEDED with Retry-After", async () => {
    const fetchImpl = (async () =>
      jsonFetchResponse(
        { error: { code: 429, message: "Resource exhausted", status: "RESOURCE_EXHAUSTED" } },
        429,
        { "retry-after": "12" },
      )) as typeof fetch;
    const app = createApp({ fetchImpl, logger: quietLogger });
    const res = await app.request(authGet("/api/verify-key"), undefined, makeEnv());
    expect(res.status).toBe(429);
    expect(res.headers.get("retry-after")).toBe("12");
    const body = await jsonBody<ApiErrorBody>(res);
    expect(body.error.code).toBe("QUOTA_EXCEEDED");
    expect(body.error.retryAfterSeconds).toBe(12);
    expect(body.error.message).toContain("密钥");
  });
});

