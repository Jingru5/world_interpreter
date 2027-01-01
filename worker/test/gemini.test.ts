import { describe, expect, it, vi } from "vitest";
import { VisionProviderError } from "../src/ai/errors";
import {
  DEFAULT_ANALYZE_PRIMARY_TIMEOUT_MS,
  DEFAULT_FALLBACK_ATTEMPT_TIMEOUT_MS,
  DEFAULT_FOLLOWUP_PRIMARY_TIMEOUT_MS,
  GeminiVisionProvider,
  type GeminiUsage,
} from "../src/ai/gemini";
import {
  SAMPLE_AI_ANALYSIS,
  SAMPLE_AI_FOLLOWUP,
  SAMPLE_AI_STAFF_MESSAGE,
  SAMPLE_ANALYSIS_RESULT,
  VALID_JPEG_BASE64,
  VALID_JPEG_DATA_URL,
  VALID_PNG_DATA_URL,
  geminiEnvelope,
  jsonFetchResponse,
  makeContext,
} from "./helpers";

function createProvider(
  fetchImpl: typeof fetch,
  overrides: Partial<ConstructorParameters<typeof GeminiVisionProvider>[0]> = {},
) {
  return new GeminiVisionProvider({
    apiKey: "test-key",
    model: "gemini-test-model",
    thinkingLevel: "medium",
    timeoutMs: 5_000,
    sleep: async () => undefined,
    fetchImpl,
    ...overrides,
  });
}

async function expectProviderError(promise: Promise<unknown>): Promise<VisionProviderError> {
  try {
    await promise;
  } catch (error) {
    expect(error).toBeInstanceOf(VisionProviderError);
    return error as VisionProviderError;
  }
  throw new Error("Expected a VisionProviderError");
}

describe("GeminiVisionProvider.analyze", () => {
  it("sends a structured-output vision request and maps the response", async () => {
    const calls: Array<{ url: string; init: RequestInit }> = [];
    const usages: GeminiUsage[] = [];
    const fetchImpl = (async (input: RequestInfo | URL, init?: RequestInit) => {
      calls.push({ url: String(input), init: init ?? {} });
      return jsonFetchResponse(geminiEnvelope(SAMPLE_AI_ANALYSIS));
    }) as typeof fetch;

    const provider = createProvider(fetchImpl, { onUsage: (usage) => usages.push(usage) });
    const context = makeContext();
    const result = await provider.analyze({ images: [VALID_JPEG_DATA_URL], context, language: "zh-CN" });

    expect(calls).toHaveLength(1);
    const call = calls[0]!;
    expect(call.url).toBe("https://generativelanguage.googleapis.com/v1beta/models/gemini-test-model:generateContent");
    const headers = call.init.headers as Record<string, string>;
    expect(headers["x-goog-api-key"]).toBe("test-key");
    expect(headers["content-type"]).toBe("application/json");
    expect(call.url).not.toContain("test-key");

    const body = JSON.parse(String(call.init.body)) as {
      systemInstruction: { parts: Array<{ text: string }> };
      contents: Array<{ role: string; parts: Array<Record<string, unknown>> }>;
      generationConfig: Record<string, unknown>;
    };
    expect(body.systemInstruction.parts[0]!.text).toContain("Look & Understand");
    expect(body.contents[0]!.role).toBe("user");
    expect(body.contents[0]!.parts[0]).toEqual({
      inlineData: { mimeType: "image/jpeg", data: VALID_JPEG_BASE64 },
    });
    const promptText = body.contents[0]!.parts[1]!.text as string;
    expect(promptText).toContain("<user_context>");
    expect(promptText).toContain("东京都");
    expect(body.generationConfig.responseMimeType).toBe("application/json");
    expect(body.generationConfig.responseSchema).toBeTruthy();
    expect(body.generationConfig.thinkingConfig).toEqual({ thinkingLevel: "medium" });
    // Deprecated sampling parameters must not be sent to Gemini 3.x models.
    expect(body.generationConfig).not.toHaveProperty("temperature");
    expect(body.generationConfig).not.toHaveProperty("topP");
    expect(body.generationConfig).not.toHaveProperty("topK");

    expect(result.scene).toBe("restaurant");
    expect(result.title).toBe("豚骨拉面");
    expect(result.subtitle).toBe("豚骨ラーメン");
    expect(result.warnings).toBeUndefined();
    expect(result.language).toBe("zh-CN");
    expect(result.sections).toHaveLength(2);
    expect(result.bottomLine).toBe("这是一碗猪骨汤拉面，汤底浓郁，趁热吃最好。");
    expect(result.keyPoints).toEqual(["汤底由猪骨熬制，含猪肉成分。", "趁热先喝汤再吃面。"]);
    expect(result.staffCard?.languageCode).toBe("ja-JP");
    expect(result.staffCard?.phrases).toHaveLength(2);
    expect(usages).toHaveLength(1);
    expect(usages[0]).toMatchObject({
      kind: "analyze",
      model: "gemini-test-model",
      promptTokens: 1200,
      candidateTokens: 350,
      totalTokens: 1550,
    });
  });

  it("omits thinkingConfig when the thinking level is disabled", async () => {
    let sentBody: Record<string, unknown> | undefined;
    const fetchImpl = (async (_input: RequestInfo | URL, init?: RequestInit) => {
      sentBody = JSON.parse(String(init?.body)) as Record<string, unknown>;
      return jsonFetchResponse(geminiEnvelope(SAMPLE_AI_ANALYSIS));
    }) as typeof fetch;
    const provider = createProvider(fetchImpl, { thinkingLevel: "" });
    await provider.analyze({ images: [VALID_JPEG_DATA_URL], context: makeContext(), language: "zh-CN" });
    const config = sentBody?.generationConfig as Record<string, unknown>;
    expect(config).not.toHaveProperty("thinkingConfig");
    expect(config.responseMimeType).toBe("application/json");
  });

  it("filters out thought parts and tolerates fenced JSON", async () => {
    const fetchImpl = (async () =>
      jsonFetchResponse(
        geminiEnvelope(null, {
          extraParts: [{ text: "internal reasoning", thought: true }],
          text: "```json\n" + JSON.stringify(SAMPLE_AI_ANALYSIS) + "\n```",
        }),
      )) as typeof fetch;
    const provider = createProvider(fetchImpl);
    const result = await provider.analyze({ images: [VALID_JPEG_DATA_URL], context: makeContext(), language: "zh-CN" });
    expect(result.title).toBe("豚骨拉面");
  });

  it("throws IMAGE_UNCLEAR when the model reports an unusable image", async () => {
    const fetchImpl = (async () =>
      jsonFetchResponse(
        geminiEnvelope({ ...SAMPLE_AI_ANALYSIS, unableToIdentify: true, evidenceLevel: "low" }),
      )) as typeof fetch;
    const provider = createProvider(fetchImpl);
    const error = await expectProviderError(
      provider.analyze({ images: [VALID_JPEG_DATA_URL], context: makeContext(), language: "zh-CN" }),
    );
    expect(error.code).toBe("IMAGE_UNCLEAR");
    expect(error.message).toContain("不够清晰");
  });

  it("throws AI_INVALID_RESPONSE for schema mismatches and non-JSON output", async () => {
    const badSchemaFetch = (async () =>
      jsonFetchResponse(geminiEnvelope({ ...SAMPLE_AI_ANALYSIS, scene: "astrology" }))) as typeof fetch;
    const schemaError = await expectProviderError(
      createProvider(badSchemaFetch).analyze({
        images: [VALID_JPEG_DATA_URL],
        context: makeContext(),
        language: "zh-CN",
      }),
    );
    expect(schemaError.code).toBe("AI_INVALID_RESPONSE");
    expect(schemaError.upstreamDetail).toContain("scene");

    const nonJsonFetch = (async () => jsonFetchResponse(geminiEnvelope(null, { text: "sorry, I cannot" }))) as typeof fetch;
    const jsonError = await expectProviderError(
      createProvider(nonJsonFetch).analyze({
        images: [VALID_JPEG_DATA_URL],
        context: makeContext(),
        language: "zh-CN",
      }),
    );
    expect(jsonError.code).toBe("AI_INVALID_RESPONSE");
  });

  it("maps safety blocks from finishReason and promptFeedback to AI_BLOCKED", async () => {
    const finishBlock = (async () =>
      jsonFetchResponse(geminiEnvelope(SAMPLE_AI_ANALYSIS, { finishReason: "SAFETY" }))) as typeof fetch;
    const error1 = await expectProviderError(
      createProvider(finishBlock).analyze({
        images: [VALID_JPEG_DATA_URL],
        context: makeContext(),
        language: "zh-CN",
      }),
    );
    expect(error1.code).toBe("AI_BLOCKED");

    const promptBlock = (async () =>
      jsonFetchResponse({ promptFeedback: { blockReason: "PROHIBITED_CONTENT" } })) as typeof fetch;
    const error2 = await expectProviderError(
      createProvider(promptBlock).analyze({
        images: [VALID_JPEG_DATA_URL],
        context: makeContext(),
        language: "zh-CN",
      }),
    );
    expect(error2.code).toBe("AI_BLOCKED");
  });

  it("maps MAX_TOKENS truncation to AI_INVALID_RESPONSE", async () => {
    const fetchImpl = (async () =>
      jsonFetchResponse(geminiEnvelope(SAMPLE_AI_ANALYSIS, { finishReason: "MAX_TOKENS" }))) as typeof fetch;
    const error = await expectProviderError(
      createProvider(fetchImpl).analyze({ images: [VALID_JPEG_DATA_URL], context: makeContext(), language: "zh-CN" }),
    );
    expect(error.code).toBe("AI_INVALID_RESPONSE");
  });

  it("maps HTTP 429 to QUOTA_EXCEEDED with Retry-After", async () => {
    const fetchImpl = (async () =>
      jsonFetchResponse(
        { error: { code: 429, message: "Resource has been exhausted", status: "RESOURCE_EXHAUSTED" } },
        429,
        { "retry-after": "30" },
      )) as typeof fetch;
    const error = await expectProviderError(
      createProvider(fetchImpl).analyze({ images: [VALID_JPEG_DATA_URL], context: makeContext(), language: "zh-CN" }),
    );
    expect(error.code).toBe("QUOTA_EXCEEDED");
    expect(error.upstreamStatus).toBe(429);
    expect(error.retryAfterSeconds).toBe(30);
    expect(error.message).toContain("密钥");
    expect(error.message).not.toContain("Resource has been exhausted");
  });

  it.each([401, 403])("maps HTTP %i key rejections to API_KEY_INVALID without retrying", async (status) => {
    const fetchImpl = vi.fn(async () =>
      jsonFetchResponse({ error: { message: "API key not valid", status: "PERMISSION_DENIED" } }, status),
    );
    const error = await expectProviderError(
      createProvider(fetchImpl as unknown as typeof fetch).analyze({
        images: [VALID_JPEG_DATA_URL],
        context: makeContext(),
        language: "zh-CN",
      }),
    );
    expect(error.code).toBe("API_KEY_INVALID");
    expect(error.message).toContain("API 密钥");
    expect(error.message).not.toContain("API key not valid");
    expect(fetchImpl).toHaveBeenCalledTimes(1);
  });

  it("maps HTTP 400 API_KEY_INVALID (from Google) to API_KEY_INVALID without retrying", async () => {
    const fetchImpl = vi.fn(async () =>
      jsonFetchResponse(
        {
          error: {
            code: 400,
            message: "API key not valid. Please pass a valid API key.",
            status: "INVALID_ARGUMENT",
            details: [{ reason: "API_KEY_INVALID" }],
          },
        },
        400,
      ),
    );
    const error = await expectProviderError(
      createProvider(fetchImpl as unknown as typeof fetch).analyze({
        images: [VALID_JPEG_DATA_URL],
        context: makeContext(),
        language: "zh-CN",
      }),
    );
    expect(error.code).toBe("API_KEY_INVALID");
    expect(error.upstreamStatus).toBe(400);
    expect(error.upstreamDetail).toContain("API key not valid");
    expect(fetchImpl).toHaveBeenCalledTimes(1);
  });

  it("maps HTTP 404 (model unavailable) to AI_UNAVAILABLE without retrying", async () => {
    const fetchImpl = vi.fn(async () =>
      jsonFetchResponse({ error: { message: "models/unknown is not found", status: "NOT_FOUND" } }, 404),
    );
    const error = await expectProviderError(
      createProvider(fetchImpl as unknown as typeof fetch).analyze({
        images: [VALID_JPEG_DATA_URL],
        context: makeContext(),
        language: "zh-CN",
      }),
    );
    expect(error.code).toBe("AI_UNAVAILABLE");
    expect(error.message).toContain("暂时不可用");
    expect(fetchImpl).toHaveBeenCalledTimes(1);
  });

  it("does not retry non-key HTTP 400 and reports a generic message", async () => {
    const fetchImpl = vi.fn(async () =>
      jsonFetchResponse(
        { error: { code: 400, message: "Request contains an invalid argument", status: "INVALID_ARGUMENT" } },
        400,
      ),
    );
    const error = await expectProviderError(
      createProvider(fetchImpl as unknown as typeof fetch).analyze({
        images: [VALID_JPEG_DATA_URL],
        context: makeContext(),
        language: "zh-CN",
      }),
    );
    expect(error.code).toBe("AI_UNAVAILABLE");
    expect(error.message).toContain("无法处理这张图片");
    expect(error.upstreamDetail).toContain("INVALID_ARGUMENT");
    expect(fetchImpl).toHaveBeenCalledTimes(1);
  });

  it("redacts the API key if upstream error details echo it", async () => {
    const fetchImpl = vi.fn(async () =>
      jsonFetchResponse(
        { error: { message: "rejected key test-key for project", status: "PERMISSION_DENIED" } },
        403,
      ),
    );
    const error = await expectProviderError(
      createProvider(fetchImpl as unknown as typeof fetch).analyze({
        images: [VALID_JPEG_DATA_URL],
        context: makeContext(),
        language: "zh-CN",
      }),
    );
    expect(error.code).toBe("API_KEY_INVALID");
    expect(error.upstreamDetail).not.toContain("test-key");
    expect(error.upstreamDetail).toContain("[redacted]");
  });

  it("retries once on 5xx and succeeds when the second attempt works", async () => {
    const sleep = vi.fn(async () => undefined);
    const fetchImpl = vi
      .fn()
      .mockResolvedValueOnce(jsonFetchResponse({ error: { message: "unavailable" } }, 503))
      .mockResolvedValueOnce(jsonFetchResponse(geminiEnvelope(SAMPLE_AI_ANALYSIS)));
    const provider = createProvider(fetchImpl as unknown as typeof fetch, { sleep });
    const result = await provider.analyze({ images: [VALID_JPEG_DATA_URL], context: makeContext(), language: "zh-CN" });
    expect(result.title).toBe("豚骨拉面");
    expect(fetchImpl).toHaveBeenCalledTimes(2);
    expect(sleep).toHaveBeenCalledTimes(1);
  });

  it("gives up after the configured attempts on persistent 5xx or network errors", async () => {
    const fetchImpl = vi.fn(async () => jsonFetchResponse({ error: { message: "down" } }, 500));
    const error = await expectProviderError(
      createProvider(fetchImpl as unknown as typeof fetch).analyze({
        images: [VALID_JPEG_DATA_URL],
        context: makeContext(),
        language: "zh-CN",
      }),
    );
    expect(error.code).toBe("AI_UNAVAILABLE");
    expect(fetchImpl).toHaveBeenCalledTimes(2);

    const networkFetch = vi.fn(async () => {
      throw new TypeError("fetch failed");
    });
    const networkError = await expectProviderError(
      createProvider(networkFetch as unknown as typeof fetch).analyze({
        images: [VALID_JPEG_DATA_URL],
        context: makeContext(),
        language: "zh-CN",
      }),
    );
    expect(networkError.code).toBe("AI_UNAVAILABLE");
    expect(networkFetch).toHaveBeenCalledTimes(2);
  });

  it("aborts slow requests and reports AI_TIMEOUT without retrying", async () => {
    const fetchImpl = vi.fn(
      (_input: RequestInfo | URL, init?: RequestInit) =>
        new Promise<Response>((_resolve, reject) => {
          init?.signal?.addEventListener("abort", () => {
            reject(Object.assign(new Error("aborted"), { name: "AbortError" }));
          });
        }),
    );
    const error = await expectProviderError(
      createProvider(fetchImpl as unknown as typeof fetch, { timeoutMs: 15 }).analyze({
        images: [VALID_JPEG_DATA_URL],
        context: makeContext(),
        language: "zh-CN",
      }),
    );
    expect(error.code).toBe("AI_TIMEOUT");
    expect(error.message).toBe("AI 响应超时了，请稍后重试。");
    expect(fetchImpl).toHaveBeenCalledTimes(1);
  });

  it("rejects a malformed image data URL before calling the network", async () => {
    const fetchImpl = vi.fn(async () => jsonFetchResponse(geminiEnvelope(SAMPLE_AI_ANALYSIS)));
    const error = await expectProviderError(
      createProvider(fetchImpl as unknown as typeof fetch).analyze({
        images: ["data:image/png;base64,AAAA"],
        context: makeContext(),
        language: "zh-CN",
      }),
    );
    expect(error.code).toBe("AI_UNAVAILABLE");
    expect(fetchImpl).not.toHaveBeenCalled();
  });
});

describe("GeminiVisionProvider fallback model", () => {
  const fallbackOptions = { fallbackModels: ["gemini-backup"] };

  function hangingFetch(calls: string[]): typeof fetch {
    return vi.fn((input: RequestInfo | URL, init?: RequestInit) => {
      calls.push(String(input));
      return new Promise<Response>((_resolve, reject) => {
        init?.signal?.addEventListener("abort", () => {
          reject(Object.assign(new Error("aborted"), { name: "AbortError" }));
        });
      });
    }) as unknown as typeof fetch;
  }

  it("documents per-model timeout slices inside the shared budget", () => {
    expect(DEFAULT_ANALYZE_PRIMARY_TIMEOUT_MS).toBe(65_000);
    expect(DEFAULT_FOLLOWUP_PRIMARY_TIMEOUT_MS).toBe(40_000);
    expect(DEFAULT_FALLBACK_ATTEMPT_TIMEOUT_MS).toBe(25_000);
  });

  it("cuts off a slow primary follow-up and finishes on the backup model", async () => {
    const calls: string[] = [];
    const usages: GeminiUsage[] = [];
    const fetchImpl = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
      calls.push(String(input));
      if (String(input).includes("gemini-test-model")) {
        return new Promise<Response>((_resolve, reject) => {
          init?.signal?.addEventListener("abort", () => {
            reject(Object.assign(new Error("aborted"), { name: "AbortError" }));
          });
        });
      }
      return jsonFetchResponse(geminiEnvelope(SAMPLE_AI_FOLLOWUP));
    }) as unknown as typeof fetch;
    const provider = createProvider(fetchImpl, {
      ...fallbackOptions,
      timeoutMs: 500,
      followupPrimaryTimeoutMs: 25,
      fallbackTimeoutMs: 100,
      onUsage: (usage) => usages.push(usage),
    });

    const result = await provider.followup({
      images: [VALID_JPEG_DATA_URL],
      previousResult: SAMPLE_ANALYSIS_RESULT,
      question: "这道菜辣吗？",
      context: makeContext({ targetLanguage: "zh-CN" }),
    });

    expect(result.answer).toContain("不辣");
    expect(calls.map((url) => url.split("/models/")[1])).toEqual([
      "gemini-test-model:generateContent",
      "gemini-backup:generateContent",
    ]);
    expect(usages).toHaveLength(1);
    expect(usages[0]!.model).toBe("gemini-backup");
  });

  it("cuts off a slow primary analysis and finishes on the backup model", async () => {
    const calls: string[] = [];
    const usages: GeminiUsage[] = [];
    const fetchImpl = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
      calls.push(String(input));
      if (String(input).includes("gemini-test-model")) {
        return new Promise<Response>((_resolve, reject) => {
          init?.signal?.addEventListener("abort", () => {
            reject(Object.assign(new Error("aborted"), { name: "AbortError" }));
          });
        });
      }
      return jsonFetchResponse(geminiEnvelope(SAMPLE_AI_ANALYSIS));
    }) as unknown as typeof fetch;
    const provider = createProvider(fetchImpl, {
      ...fallbackOptions,
      timeoutMs: 500,
      analyzePrimaryTimeoutMs: 25,
      fallbackTimeoutMs: 100,
      onUsage: (usage) => usages.push(usage),
    });

    const result = await provider.analyze({
      images: [VALID_JPEG_DATA_URL],
      context: makeContext(),
      language: "zh-CN",
    });

    expect(result.title).toBe("豚骨拉面");
    expect(calls).toHaveLength(2);
    expect(calls[1]).toContain("/models/gemini-backup:generateContent");
    expect(usages[0]!.model).toBe("gemini-backup");
  });

  it("gives each fallback its own time slice and reports AI_TIMEOUT when the whole chain times out", async () => {
    const calls: string[] = [];
    const fetchImpl = hangingFetch(calls);
    const provider = createProvider(fetchImpl, {
      fallbackModels: ["gemini-backup-1", "gemini-backup-2"],
      timeoutMs: 600,
      analyzePrimaryTimeoutMs: 25,
      fallbackTimeoutMs: 25,
    });

    const error = await expectProviderError(
      provider.analyze({ images: [VALID_JPEG_DATA_URL], context: makeContext(), language: "zh-CN" }),
    );

    expect(error.code).toBe("AI_TIMEOUT");
    expect(error.message).toBe("AI 响应超时了，请稍后重试。");
    expect(calls.map((url) => url.split("/models/")[1])).toEqual([
      "gemini-test-model:generateContent",
      "gemini-backup-1:generateContent",
      "gemini-backup-2:generateContent",
    ]);
    expect(error.upstreamDetail).toContain("primary gemini-test-model");
    expect(error.upstreamDetail).toContain("fallback gemini-backup-1");
    expect(error.upstreamDetail).toContain("fallback gemini-backup-2");
    expect(error.upstreamDetail).toContain("timed out");
  });

  it("moves past a hanging fallback to the next model when budget remains", async () => {
    const calls: string[] = [];
    const usages: GeminiUsage[] = [];
    const fetchImpl = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = String(input);
      calls.push(url);
      if (url.includes("gemini-backup-1")) {
        return new Promise<Response>((_resolve, reject) => {
          init?.signal?.addEventListener("abort", () => {
            reject(Object.assign(new Error("aborted"), { name: "AbortError" }));
          });
        });
      }
      if (url.includes("gemini-test-model")) {
        return jsonFetchResponse({ error: { message: "overloaded", status: "UNAVAILABLE" } }, 503);
      }
      return jsonFetchResponse(geminiEnvelope(SAMPLE_AI_ANALYSIS));
    }) as unknown as typeof fetch;
    const provider = createProvider(fetchImpl, {
      fallbackModels: ["gemini-backup-1", "gemini-backup-2"],
      timeoutMs: 2_000,
      analyzePrimaryTimeoutMs: 1_200,
      fallbackTimeoutMs: 25,
      sleep: async () => undefined,
      onUsage: (usage) => usages.push(usage),
    });

    const result = await provider.analyze({
      images: [VALID_JPEG_DATA_URL],
      context: makeContext(),
      language: "zh-CN",
    });

    expect(result.title).toBe("豚骨拉面");
    expect(calls.map((url) => url.split("/models/")[1])).toEqual([
      "gemini-test-model:generateContent",
      "gemini-test-model:generateContent",
      "gemini-backup-1:generateContent",
      "gemini-backup-2:generateContent",
    ]);
    expect(usages[0]!.model).toBe("gemini-backup-2");
  });

  it("does not start another model when the total budget is nearly exhausted", async () => {
    const calls: string[] = [];
    const fetchImpl = hangingFetch(calls);
    const provider = createProvider(fetchImpl, {
      ...fallbackOptions,
      timeoutMs: 80,
      analyzePrimaryTimeoutMs: 60,
      fallbackTimeoutMs: 60,
    });

    const error = await expectProviderError(
      provider.analyze({ images: [VALID_JPEG_DATA_URL], context: makeContext(), language: "zh-CN" }),
    );

    expect(error.code).toBe("AI_TIMEOUT");
    expect(calls).toHaveLength(1);
  });

  it("falls back to the backup model when the primary stays overloaded (503)", async () => {
    const calls: Array<{ url: string; headers: Record<string, string> }> = [];
    const usages: GeminiUsage[] = [];
    const fetchImpl = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
      calls.push({ url: String(input), headers: { ...(init?.headers as Record<string, string>) } });
      if (String(input).includes("gemini-test-model")) {
        return jsonFetchResponse(
          {
            error: {
              code: 503,
              message: "This model is currently experiencing high demand",
              status: "UNAVAILABLE",
            },
          },
          503,
        );
      }
      return jsonFetchResponse(geminiEnvelope(SAMPLE_AI_ANALYSIS));
    });
    const sleep = vi.fn(async () => undefined);
    const provider = createProvider(fetchImpl as unknown as typeof fetch, {
      ...fallbackOptions,
      sleep,
      onUsage: (usage) => usages.push(usage),
    });
    const result = await provider.analyze({ images: [VALID_JPEG_DATA_URL], context: makeContext(), language: "zh-CN" });

    expect(result.title).toBe("豚骨拉面");
    expect(calls.map((call) => call.url)).toEqual([
      "https://generativelanguage.googleapis.com/v1beta/models/gemini-test-model:generateContent",
      "https://generativelanguage.googleapis.com/v1beta/models/gemini-test-model:generateContent",
      "https://generativelanguage.googleapis.com/v1beta/models/gemini-backup:generateContent",
    ]);
    for (const call of calls) {
      expect(call.headers["x-goog-api-key"]).toBe("test-key");
      expect(call.url).not.toContain("test-key");
    }
    expect(usages).toHaveLength(1);
    expect(usages[0]!.model).toBe("gemini-backup");
    expect(sleep).toHaveBeenCalledTimes(1);
  });

  it("falls back immediately on 404 (retired model) and on network failures after retrying primary", async () => {
    const calls404: string[] = [];
    const fetch404 = vi.fn(async (input: RequestInfo | URL) => {
      calls404.push(String(input));
      if (String(input).includes("gemini-test-model")) {
        return jsonFetchResponse(
          { error: { message: "models/gemini-test-model is not found", status: "NOT_FOUND" } },
          404,
        );
      }
      return jsonFetchResponse(geminiEnvelope(SAMPLE_AI_ANALYSIS));
    });
    const result404 = await createProvider(fetch404 as unknown as typeof fetch, fallbackOptions).analyze({
      images: [VALID_JPEG_DATA_URL],
      context: makeContext(),
      language: "zh-CN",
    });
    expect(result404.title).toBe("豚骨拉面");
    expect(calls404).toHaveLength(2);
    expect(calls404[1]).toContain("/models/gemini-backup:generateContent");

    const networkCalls: string[] = [];
    const networkFetch = vi.fn(async (input: RequestInfo | URL) => {
      networkCalls.push(String(input));
      if (String(input).includes("gemini-test-model")) throw new TypeError("fetch failed");
      return jsonFetchResponse(geminiEnvelope(SAMPLE_AI_ANALYSIS));
    });
    const networkResult = await createProvider(networkFetch as unknown as typeof fetch, fallbackOptions).analyze({
      images: [VALID_JPEG_DATA_URL],
      context: makeContext(),
      language: "zh-CN",
    });
    expect(networkResult.title).toBe("豚骨拉面");
    expect(networkCalls).toHaveLength(3);
    expect(networkCalls[2]).toContain("/models/gemini-backup:generateContent");
  });

  it("reports AI_UNAVAILABLE busy when both models return 503", async () => {
    const fetchImpl = vi.fn(async () =>
      jsonFetchResponse(
        {
          error: {
            code: 503,
            message: "This model is currently experiencing high demand",
            status: "UNAVAILABLE",
          },
        },
        503,
      ),
    );
    const error = await expectProviderError(
      createProvider(fetchImpl as unknown as typeof fetch, fallbackOptions).analyze({
        images: [VALID_JPEG_DATA_URL],
        context: makeContext(),
        language: "zh-CN",
      }),
    );
    expect(error.code).toBe("AI_UNAVAILABLE");
    expect(error.message).toBe("AI 服务当前繁忙，请稍后重试。");
    expect(error.upstreamStatus).toBe(503);
    expect(error.upstreamDetail).toContain("primary gemini-test-model");
    expect(error.upstreamDetail).toContain("fallback gemini-backup");
    expect(fetchImpl).toHaveBeenCalledTimes(3);
  });

  it("falls back to the backup model on HTTP 429 quota/rate-limit errors", async () => {
    const calls: string[] = [];
    const usages: GeminiUsage[] = [];
    const fetchImpl = vi.fn(async (input: RequestInfo | URL) => {
      calls.push(String(input));
      if (String(input).includes("gemini-test-model")) {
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
    });
    const result = await createProvider(fetchImpl as unknown as typeof fetch, {
      ...fallbackOptions,
      onUsage: (usage) => usages.push(usage),
    }).analyze({ images: [VALID_JPEG_DATA_URL], context: makeContext(), language: "zh-CN" });

    expect(result.title).toBe("豚骨拉面");
    expect(calls).toHaveLength(2);
    expect(calls[0]).toContain("/models/gemini-test-model:generateContent");
    expect(calls[1]).toContain("/models/gemini-backup:generateContent");
    expect(usages[0]!.model).toBe("gemini-backup");
  });

  it("classifies 429 quota failures and reads RetryInfo delay when both models fail", async () => {
    const dailyFetch = vi.fn(async () =>
      jsonFetchResponse(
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
              { "@type": "type.googleapis.com/google.rpc.RetryInfo", retryDelay: "42s" },
            ],
          },
        },
        429,
      ),
    );
    const dailyError = await expectProviderError(
      createProvider(dailyFetch as unknown as typeof fetch, fallbackOptions).analyze({
        images: [VALID_JPEG_DATA_URL],
        context: makeContext(),
        language: "zh-CN",
      }),
    );
    expect(dailyError.code).toBe("QUOTA_EXCEEDED");
    expect(dailyError.upstreamStatus).toBe(429);
    expect(dailyError.retryAfterSeconds).toBe(42);
    expect(dailyError.message).toContain("今日额度");
    expect(dailyError.message).not.toContain("Resource");
    expect(dailyFetch).toHaveBeenCalledTimes(2);
    expect(dailyError.upstreamDetail).toContain("primary gemini-test-model");
    expect(dailyError.upstreamDetail).toContain("fallback gemini-backup");
    expect(dailyError.upstreamDetail).toContain("GenerateRequestsPerDayPerProjectPerModel-FreeTier");

    const rateFetch = vi.fn(async () =>
      jsonFetchResponse(
        {
          error: {
            code: 429,
            message: "Quota exceeded for quota metric 'Generate Content API requests per minute'",
            status: "RESOURCE_EXHAUSTED",
            details: [
              {
                "@type": "type.googleapis.com/google.rpc.QuotaFailure",
                violations: [{ quotaId: "GenerateRequestsPerMinutePerProjectPerModel-FreeTier" }],
              },
              { "@type": "type.googleapis.com/google.rpc.RetryInfo", retryDelay: "17s" },
            ],
          },
        },
        429,
      ),
    );
    const rateError = await expectProviderError(
      createProvider(rateFetch as unknown as typeof fetch, fallbackOptions).analyze({
        images: [VALID_JPEG_DATA_URL],
        context: makeContext(),
        language: "zh-CN",
      }),
    );
    expect(rateError.code).toBe("QUOTA_EXCEEDED");
    expect(rateError.retryAfterSeconds).toBe(17);
    expect(rateError.message).toContain("请求频率");
    expect(rateError.message).not.toContain("requests per minute");
    expect(rateFetch).toHaveBeenCalledTimes(2);
  });

  it("does not fall back on invalid keys or bad requests, nor on timeouts with no budget left", async () => {
    const invalidKeyFetch = vi.fn(async () =>
      jsonFetchResponse(
        {
          error: {
            message: "API key not valid",
            status: "INVALID_ARGUMENT",
            details: [{ reason: "API_KEY_INVALID" }],
          },
        },
        400,
      ),
    );
    const keyError = await expectProviderError(
      createProvider(invalidKeyFetch as unknown as typeof fetch, fallbackOptions).analyze({
        images: [VALID_JPEG_DATA_URL],
        context: makeContext(),
        language: "zh-CN",
      }),
    );
    expect(keyError.code).toBe("API_KEY_INVALID");
    expect(invalidKeyFetch).toHaveBeenCalledTimes(1);

    const badRequestFetch = vi.fn(async () =>
      jsonFetchResponse(
        { error: { message: "Request contains an invalid argument", status: "INVALID_ARGUMENT" } },
        400,
      ),
    );
    const badRequestError = await expectProviderError(
      createProvider(badRequestFetch as unknown as typeof fetch, fallbackOptions).analyze({
        images: [VALID_JPEG_DATA_URL],
        context: makeContext(),
        language: "zh-CN",
      }),
    );
    expect(badRequestError.code).toBe("AI_UNAVAILABLE");
    expect(badRequestFetch).toHaveBeenCalledTimes(1);

    const slowFetch = vi.fn(
      (_input: RequestInfo | URL, init?: RequestInit) =>
        new Promise<Response>((_resolve, reject) => {
          init?.signal?.addEventListener("abort", () => {
            reject(Object.assign(new Error("aborted"), { name: "AbortError" }));
          });
        }),
    );
    const timeoutError = await expectProviderError(
      createProvider(slowFetch as unknown as typeof fetch, { ...fallbackOptions, timeoutMs: 15 }).analyze({
        images: [VALID_JPEG_DATA_URL],
        context: makeContext(),
        language: "zh-CN",
      }),
    );
    expect(timeoutError.code).toBe("AI_TIMEOUT");
    expect(slowFetch).toHaveBeenCalledTimes(1);
  });

  it("tries multiple fallbacks in order and records the model that finally succeeds", async () => {
    const calls: string[] = [];
    const usages: GeminiUsage[] = [];
    const fetchImpl = vi.fn(async (input: RequestInfo | URL) => {
      const url = String(input);
      calls.push(url);
      if (url.includes("gemini-test-model") || url.includes("gemini-backup-1")) {
        return jsonFetchResponse(
          {
            error: {
              code: 429,
              message: "You exceeded your current quota",
              status: "RESOURCE_EXHAUSTED",
              details: [
                {
                  "@type": "type.googleapis.com/google.rpc.QuotaFailure",
                  violations: [{ quotaId: "GenerateRequestsPerMinutePerProjectPerModel-FreeTier" }],
                },
              ],
            },
          },
          429,
        );
      }
      return jsonFetchResponse(geminiEnvelope(SAMPLE_AI_ANALYSIS));
    });
    const provider = createProvider(fetchImpl as unknown as typeof fetch, {
      fallbackModels: ["gemini-backup-1", "gemini-backup-2"],
      onUsage: (usage) => usages.push(usage),
    });
    const result = await provider.analyze({
      images: [VALID_JPEG_DATA_URL],
      context: makeContext(),
      language: "zh-CN",
    });

    expect(result.title).toBe("豚骨拉面");
    expect(calls.map((url) => url.split("/models/")[1])).toEqual([
      "gemini-test-model:generateContent",
      "gemini-backup-1:generateContent",
      "gemini-backup-2:generateContent",
    ]);
    expect(usages).toHaveLength(1);
    expect(usages[0]!.model).toBe("gemini-backup-2");
  });

  it("continues through overloaded fallbacks until a later model succeeds", async () => {
    const calls: string[] = [];
    const fetchImpl = vi.fn(async (input: RequestInfo | URL) => {
      const url = String(input);
      calls.push(url);
      if (url.includes("gemini-backup-2")) {
        return jsonFetchResponse(geminiEnvelope(SAMPLE_AI_ANALYSIS));
      }
      return jsonFetchResponse(
        { error: { code: 503, message: "high demand", status: "UNAVAILABLE" } },
        503,
      );
    });
    const result = await createProvider(fetchImpl as unknown as typeof fetch, {
      fallbackModels: ["gemini-backup-1", "gemini-backup-2"],
      sleep: async () => undefined,
    }).analyze({ images: [VALID_JPEG_DATA_URL], context: makeContext(), language: "zh-CN" });

    expect(result.title).toBe("豚骨拉面");
    // Primary gets 2 attempts; each fallback is tried once.
    expect(calls.map((url) => url.split("/models/")[1])).toEqual([
      "gemini-test-model:generateContent",
      "gemini-test-model:generateContent",
      "gemini-backup-1:generateContent",
      "gemini-backup-2:generateContent",
    ]);
  });

  it("does not try later fallbacks after a non-availability error on an earlier fallback", async () => {
    const calls: string[] = [];
    const fetchImpl = vi.fn(async (input: RequestInfo | URL) => {
      const url = String(input);
      calls.push(url);
      if (url.includes("gemini-test-model")) {
        return jsonFetchResponse({ error: { message: "overloaded", status: "UNAVAILABLE" } }, 503);
      }
      if (url.includes("gemini-backup-1")) {
        return jsonFetchResponse(
          { error: { code: 400, message: "Invalid image payload", status: "INVALID_ARGUMENT" } },
          400,
        );
      }
      return jsonFetchResponse(geminiEnvelope(SAMPLE_AI_ANALYSIS));
    });
    const error = await expectProviderError(
      createProvider(fetchImpl as unknown as typeof fetch, {
        fallbackModels: ["gemini-backup-1", "gemini-backup-2"],
      }).analyze({ images: [VALID_JPEG_DATA_URL], context: makeContext(), language: "zh-CN" }),
    );

    expect(error.code).toBe("AI_UNAVAILABLE");
    expect(error.upstreamStatus).toBe(400);
    expect(error.upstreamDetail).toContain("primary gemini-test-model");
    expect(error.upstreamDetail).toContain("fallback gemini-backup-1");
    expect(error.upstreamDetail).not.toContain("gemini-backup-2");
    expect(calls).toHaveLength(3);
  });

  it("aggregates every failed model into diagnostics when the whole chain fails", async () => {
    const calls: string[] = [];
    const fetchImpl = vi.fn(async (input: RequestInfo | URL) => {
      const url = String(input);
      calls.push(url);
      if (url.includes("gemini-backup-1")) {
        return jsonFetchResponse(
          { error: { code: 503, message: "high demand", status: "UNAVAILABLE" } },
          503,
        );
      }
      if (url.includes("gemini-backup-2")) {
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
          { "retry-after": "5" },
        );
      }
      return jsonFetchResponse(
        {
          error: {
            code: 429,
            message: "Quota exceeded per minute",
            status: "RESOURCE_EXHAUSTED",
            details: [
              {
                "@type": "type.googleapis.com/google.rpc.QuotaFailure",
                violations: [{ quotaId: "GenerateRequestsPerMinutePerProjectPerModel-FreeTier" }],
              },
            ],
          },
        },
        429,
      );
    });
    const error = await expectProviderError(
      createProvider(fetchImpl as unknown as typeof fetch, {
        fallbackModels: ["gemini-backup-1", "gemini-backup-2"],
      }).analyze({ images: [VALID_JPEG_DATA_URL], context: makeContext(), language: "zh-CN" }),
    );

    expect(error.code).toBe("QUOTA_EXCEEDED");
    expect(error.upstreamStatus).toBe(429);
    expect(error.retryAfterSeconds).toBe(5);
    expect(error.message).toContain("今日额度");
    expect(error.upstreamDetail).toContain("primary gemini-test-model");
    expect(error.upstreamDetail).toContain("fallback gemini-backup-1");
    expect(error.upstreamDetail).toContain("fallback gemini-backup-2");
    expect(error.upstreamDetail).toContain("GenerateRequestsPerDayPerProjectPerModel-FreeTier");
    expect(calls).toHaveLength(3);
  });

  it("deduplicates fallback models and ignores blank or primary entries", async () => {
    const calls: string[] = [];
    const fetchImpl = vi.fn(async (input: RequestInfo | URL) => {
      const url = String(input);
      calls.push(url);
      if (url.includes("gemini-test-model")) {
        return jsonFetchResponse(
          { error: { code: 503, message: "high demand", status: "UNAVAILABLE" } },
          503,
        );
      }
      return jsonFetchResponse(geminiEnvelope(SAMPLE_AI_ANALYSIS));
    });
    const result = await createProvider(fetchImpl as unknown as typeof fetch, {
      fallbackModels: [" ", "gemini-backup", "gemini-test-model", "gemini-backup", ""],
      sleep: async () => undefined,
    }).analyze({ images: [VALID_JPEG_DATA_URL], context: makeContext(), language: "zh-CN" });

    expect(result.title).toBe("豚骨拉面");
    expect(calls.map((url) => url.split("/models/")[1])).toEqual([
      "gemini-test-model:generateContent",
      "gemini-test-model:generateContent",
      "gemini-backup:generateContent",
    ]);
  });

  it("uses the fallback model for follow-up requests too", async () => {
    const calls: string[] = [];
    const fetchImpl = vi.fn(async (input: RequestInfo | URL) => {
      calls.push(String(input));
      if (String(input).includes("gemini-test-model")) {
        return jsonFetchResponse({ error: { message: "overloaded", status: "UNAVAILABLE" } }, 503);
      }
      return jsonFetchResponse(geminiEnvelope(SAMPLE_AI_FOLLOWUP));
    });
    const result = await createProvider(fetchImpl as unknown as typeof fetch, fallbackOptions).followup({
      images: [VALID_JPEG_DATA_URL],
      previousResult: SAMPLE_ANALYSIS_RESULT,
      question: "这道菜辣吗？",
      context: makeContext({ targetLanguage: "zh-CN" }),
    });
    expect(result.answer).toContain("不辣");
    expect(calls.at(-1)).toContain("/models/gemini-backup:generateContent");
  });

  it("ignores a fallback model equal to the primary or explicitly disabled", async () => {
    const sameFetch = vi.fn(async () => jsonFetchResponse({ error: { message: "down" } }, 500));
    const sameError = await expectProviderError(
      createProvider(sameFetch as unknown as typeof fetch, {
        fallbackModels: ["gemini-test-model"],
      }).analyze({
        images: [VALID_JPEG_DATA_URL],
        context: makeContext(),
        language: "zh-CN",
      }),
    );
    expect(sameError.code).toBe("AI_UNAVAILABLE");
    expect(sameFetch).toHaveBeenCalledTimes(2);

    const disabledFetch = vi.fn(async () => jsonFetchResponse({ error: { message: "down" } }, 500));
    await expectProviderError(
      createProvider(disabledFetch as unknown as typeof fetch, { fallbackModels: [] }).analyze({
        images: [VALID_JPEG_DATA_URL],
        context: makeContext(),
        language: "zh-CN",
      }),
    );
    expect(disabledFetch).toHaveBeenCalledTimes(2);
  });
});

describe("GeminiVisionProvider.followup", () => {
  it("reuses the image and previous analysis and returns a validated answer", async () => {
    let sentBody: {
      contents: Array<{ parts: Array<Record<string, unknown>> }>;
      generationConfig: Record<string, unknown>;
      systemInstruction: { parts: Array<{ text: string }> };
    } | undefined;
    const fetchImpl = (async (_input: RequestInfo | URL, init?: RequestInit) => {
      sentBody = JSON.parse(String(init?.body)) as typeof sentBody;
      return jsonFetchResponse(geminiEnvelope(SAMPLE_AI_FOLLOWUP));
    }) as typeof fetch;

    const provider = createProvider(fetchImpl);
    const result = await provider.followup({
      images: [VALID_JPEG_DATA_URL],
      previousResult: SAMPLE_ANALYSIS_RESULT,
      question: "这道菜辣吗？",
      context: makeContext({ targetLanguage: "zh-CN" }),
    });

    expect(result.answer).toContain("不辣");
    expect(result.language).toBe("zh-CN");
    expect(result.warnings).toBeUndefined();
    expect(result.followUpSuggestions).toEqual(["汤底是怎么做的？"]);

    const body = sentBody!;
    expect(body.systemInstruction.parts[0]!.text).toContain("follow-up question");
    expect(body.contents[0]!.parts[0]).toEqual({
      inlineData: { mimeType: "image/jpeg", data: VALID_JPEG_BASE64 },
    });
    const prompt = body.contents[0]!.parts[1]!.text as string;
    expect(prompt).toContain("<previous_analysis>");
    expect(prompt).toContain("豚骨拉面");
    expect(prompt).toContain("这道菜辣吗？");
    expect(body.generationConfig.responseSchema).toBeTruthy();
  });

  it("rejects follow-up answers that fail validation", async () => {
    const fetchImpl = (async () =>
      jsonFetchResponse(geminiEnvelope({ answer: "", followUpSuggestions: null, warnings: null, language: "zh-CN" }))) as typeof fetch;
    const error = await expectProviderError(
      createProvider(fetchImpl).followup({
        images: [VALID_JPEG_DATA_URL],
        previousResult: SAMPLE_ANALYSIS_RESULT,
        question: "这道菜辣吗？",
        context: makeContext(),
      }),
    );
    expect(error.code).toBe("AI_INVALID_RESPONSE");
  });

  it("attaches every saved image to follow-up requests", async () => {
    let sentBody: { contents: Array<{ parts: Array<Record<string, unknown>> }> } | undefined;
    const fetchImpl = (async (_input: RequestInfo | URL, init?: RequestInit) => {
      sentBody = JSON.parse(String(init?.body)) as typeof sentBody;
      return jsonFetchResponse(geminiEnvelope(SAMPLE_AI_FOLLOWUP));
    }) as typeof fetch;
    await createProvider(fetchImpl).followup({
      images: [VALID_JPEG_DATA_URL, VALID_PNG_DATA_URL],
      previousResult: SAMPLE_ANALYSIS_RESULT,
      question: "背面写了什么？",
      context: makeContext(),
    });
    const parts = sentBody!.contents[0]!.parts;
    expect(parts).toHaveLength(3);
    expect(parts[0]).toMatchObject({ inlineData: { mimeType: "image/jpeg" } });
    expect(parts[1]).toMatchObject({ inlineData: { mimeType: "image/png" } });
    expect(parts[2]!.text).toContain("背面写了什么？");
  });
});

describe("GeminiVisionProvider multiple images and staff message", () => {
  it("attaches multiple analysis images in order in one request", async () => {
    let sentBody: { contents: Array<{ parts: Array<Record<string, unknown>> }> } | undefined;
    const fetchImpl = (async (_input: RequestInfo | URL, init?: RequestInit) => {
      sentBody = JSON.parse(String(init?.body)) as typeof sentBody;
      return jsonFetchResponse(geminiEnvelope(SAMPLE_AI_ANALYSIS));
    }) as typeof fetch;
    const result = await createProvider(fetchImpl).analyze({
      images: [VALID_JPEG_DATA_URL, VALID_PNG_DATA_URL],
      context: makeContext(),
      language: "zh-CN",
    });
    expect(result.title).toBe("豚骨拉面");
    const parts = sentBody!.contents[0]!.parts;
    expect(parts).toHaveLength(3);
    expect(parts[0]).toEqual({ inlineData: { mimeType: "image/jpeg", data: VALID_JPEG_BASE64 } });
    expect(parts[1]).toMatchObject({ inlineData: { mimeType: "image/png" } });
    expect(parts[2]!.text).toContain("attached image(s)");
  });

  it("translates a short message with a text-only request and records staff usage", async () => {
    let sentBody:
      | {
          contents: Array<{ parts: Array<Record<string, unknown>> }>;
          systemInstruction: { parts: Array<{ text: string }> };
          generationConfig: Record<string, unknown>;
        }
      | undefined;
    const usages: GeminiUsage[] = [];
    const fetchImpl = (async (_input: RequestInfo | URL, init?: RequestInit) => {
      sentBody = JSON.parse(String(init?.body)) as typeof sentBody;
      return jsonFetchResponse(geminiEnvelope(SAMPLE_AI_STAFF_MESSAGE));
    }) as typeof fetch;
    const result = await createProvider(fetchImpl, { onUsage: (usage) => usages.push(usage) }).staffMessage({
      previousResult: SAMPLE_ANALYSIS_RESULT,
      message: "我对花生过敏，请确认这道菜不含花生。",
      context: makeContext(),
    });

    expect(result).toEqual({
      languageCode: "ja-JP",
      languageName: "日语",
      localText: SAMPLE_AI_STAFF_MESSAGE.text,
    });
    const body = sentBody!;
    expect(body.systemInstruction.parts[0]!.text).toContain("short message");
    expect(body.generationConfig.responseSchema).toBeTruthy();
    expect(body.contents[0]!.parts).toHaveLength(1);
    const prompt = body.contents[0]!.parts[0]!.text as string;
    expect(prompt).toContain("<message_to_translate>\n我对花生过敏，请确认这道菜不含花生。\n</message_to_translate>");
    expect(usages).toHaveLength(1);
    expect(usages[0]!.kind).toBe("staff");
  });

  it("rejects malformed staff message output", async () => {
    const fetchImpl = (async () =>
      jsonFetchResponse(geminiEnvelope({ languageCode: "ja-JP", languageName: "日语", text: "" }))) as typeof fetch;
    const error = await expectProviderError(
      createProvider(fetchImpl).staffMessage({
        previousResult: SAMPLE_ANALYSIS_RESULT,
        message: "这个多少钱？",
        context: makeContext(),
      }),
    );
    expect(error.code).toBe("AI_INVALID_RESPONSE");
  });
});
