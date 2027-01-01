import { describe, expect, it, vi } from "vitest";
import { VisionProviderError } from "../src/ai/errors";
import { verifyGeminiApiKey } from "../src/ai/verifyKey";
import { TEST_API_KEY, jsonFetchResponse } from "./helpers";

async function expectVerifyError(promise: Promise<unknown>): Promise<VisionProviderError> {
  try {
    await promise;
  } catch (error) {
    expect(error).toBeInstanceOf(VisionProviderError);
    return error as VisionProviderError;
  }
  throw new Error("Expected a VisionProviderError");
}

function baseOptions(fetchImpl: typeof fetch, overrides: Partial<Parameters<typeof verifyGeminiApiKey>[0]> = {}) {
  return {
    apiKey: TEST_API_KEY,
    model: "gemini-test-model",
    baseUrl: "https://generativelanguage.googleapis.com/",
    timeoutMs: 5_000,
    fetchImpl,
    ...overrides,
  };
}

describe("verifyGeminiApiKey", () => {
  it("GETs the model endpoint with the key only in the x-goog-api-key header", async () => {
    const calls: Array<{ url: string; init: RequestInit }> = [];
    const fetchImpl = (async (input: RequestInfo | URL, init?: RequestInit) => {
      calls.push({ url: String(input), init: init ?? {} });
      return jsonFetchResponse({ name: "models/gemini-test-model" });
    }) as typeof fetch;

    await verifyGeminiApiKey(baseOptions(fetchImpl));

    expect(calls).toHaveLength(1);
    const call = calls[0]!;
    expect(call.url).toBe("https://generativelanguage.googleapis.com/v1beta/models/gemini-test-model");
    expect(call.url).not.toContain(TEST_API_KEY);
    expect(call.init.method).toBe("GET");
    expect((call.init.headers as Record<string, string>)["x-goog-api-key"]).toBe(TEST_API_KEY);
    expect(call.init.body).toBeUndefined();
  });

  it("percent-encodes model path segments", async () => {
    const fetchImpl = vi.fn(async () => jsonFetchResponse({})) as unknown as typeof fetch;
    await verifyGeminiApiKey(baseOptions(fetchImpl, { model: "publishers/google/models/gemini-test" }));
    const [url] = (fetchImpl as unknown as ReturnType<typeof vi.fn>).mock.calls[0] as [string];
    expect(url).toBe(
      "https://generativelanguage.googleapis.com/v1beta/models/publishers/google/models/gemini-test",
    );
  });

  it.each([400, 401, 403])("maps HTTP %i key rejections to API_KEY_INVALID", async (status) => {
    const fetchImpl = vi.fn(async () =>
      jsonFetchResponse(
        {
          error: {
            code: status,
            message: "API key not valid. Please pass a valid API key.",
            status: status === 400 ? "INVALID_ARGUMENT" : "PERMISSION_DENIED",
            details: [{ reason: "API_KEY_INVALID" }],
          },
        },
        status,
      ),
    ) as unknown as typeof fetch;
    const error = await expectVerifyError(verifyGeminiApiKey(baseOptions(fetchImpl)));
    expect(error.code).toBe("API_KEY_INVALID");
    expect(error.message).toContain("API 密钥");
    expect(error.message).not.toContain("API key not valid");
    expect(error.upstreamStatus).toBe(status);
  });

  it("maps 429 to QUOTA_EXCEEDED with Retry-After", async () => {
    const fetchImpl = (async () =>
      jsonFetchResponse(
        { error: { code: 429, message: "Resource exhausted", status: "RESOURCE_EXHAUSTED" } },
        429,
        { "retry-after": "45" },
      )) as typeof fetch;
    const error = await expectVerifyError(verifyGeminiApiKey(baseOptions(fetchImpl)));
    expect(error.code).toBe("QUOTA_EXCEEDED");
    expect(error.retryAfterSeconds).toBe(45);
    expect(error.message).toContain("密钥");
  });

  it("classifies daily 429 quota errors and reads RetryInfo delay", async () => {
    const fetchImpl = (async () =>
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
      )) as typeof fetch;
    const error = await expectVerifyError(verifyGeminiApiKey(baseOptions(fetchImpl)));
    expect(error.code).toBe("QUOTA_EXCEEDED");
    expect(error.retryAfterSeconds).toBe(42);
    expect(error.message).toContain("今日额度");
    expect(error.message).not.toContain("Resource");
  });

  it("maps 404, 5xx and network failures to AI_UNAVAILABLE", async () => {
    for (const status of [404, 503]) {
      const fetchImpl = vi.fn(async () =>
        jsonFetchResponse({ error: { message: "nope", status: "UNAVAILABLE" } }, status),
      ) as unknown as typeof fetch;
      const error = await expectVerifyError(verifyGeminiApiKey(baseOptions(fetchImpl)));
      expect(error.code).toBe("AI_UNAVAILABLE");
      expect(error.upstreamStatus).toBe(status);
    }

    const networkFetch = vi.fn(async () => {
      throw new TypeError("fetch failed");
    }) as unknown as typeof fetch;
    const networkError = await expectVerifyError(verifyGeminiApiKey(baseOptions(networkFetch)));
    expect(networkError.code).toBe("AI_UNAVAILABLE");
  });

  it("times out slow verification requests with AI_TIMEOUT", async () => {
    const fetchImpl = vi.fn(
      (_input: RequestInfo | URL, init?: RequestInit) =>
        new Promise<Response>((_resolve, reject) => {
          init?.signal?.addEventListener("abort", () => {
            reject(Object.assign(new Error("aborted"), { name: "AbortError" }));
          });
        }),
    ) as unknown as typeof fetch;
    const error = await expectVerifyError(verifyGeminiApiKey(baseOptions(fetchImpl, { timeoutMs: 15 })));
    expect(error.code).toBe("AI_TIMEOUT");
  });

  it("redacts the key if upstream error details echo it", async () => {
    const fetchImpl = (async () =>
      jsonFetchResponse(
        { error: { message: `API key not valid: ${TEST_API_KEY}`, status: "INVALID_ARGUMENT" } },
        400,
      )) as typeof fetch;
    const error = await expectVerifyError(verifyGeminiApiKey(baseOptions(fetchImpl)));
    expect(error.code).toBe("API_KEY_INVALID");
    expect(error.upstreamDetail).not.toContain(TEST_API_KEY);
    expect(error.upstreamDetail).toContain("[redacted]");
  });
});
