import {
  API_KEY_HEADER,
  DEFAULT_PUBLIC_CONFIG,
  type FollowupResult,
  type PublicConfig,
} from "@look-understand/shared";
import { describe, expect, it, vi } from "vitest";
import { makeAnalysisResult, makeContext } from "../test/fixtures";
import {
  ApiClientError,
  analyzeImage,
  apiBaseUrl,
  apiUrl,
  askFollowup,
  fetchHealth,
  fetchPublicConfig,
  mergePublicConfig,
  translateStaffMessage,
  verifyApiKey,
} from "./api";

const TEST_KEY = "AIzaSyTestKey_0123456789abcdef";
const AQ_KEY = "AQ.Ab8RN6FakeKey_0123456789abcdefghijklmnopqrstuvwxyz";

function fakeResponse(body: unknown, status = 200): Response {
  return {
    ok: status >= 200 && status < 300,
    status,
    json: async () => body,
  } as unknown as Response;
}

function jsonFetch(body: unknown, status = 200) {
  return vi.fn(async (_input: RequestInfo | URL, _init?: RequestInit) => fakeResponse(body, status));
}

function hangingFetch(): { fetchImpl: typeof fetch; signal?: () => AbortSignal | null | undefined } {
  let captured: AbortSignal | null | undefined;
  const fetchImpl = ((_input: RequestInfo | URL, init?: RequestInit) => {
    captured = init?.signal;
    return new Promise<Response>((_resolve, reject) => {
      const abort = () => reject(new DOMException("The operation was aborted.", "AbortError"));
      if (init?.signal?.aborted) {
        abort();
        return;
      }
      init?.signal?.addEventListener("abort", abort);
    });
  }) as typeof fetch;
  return { fetchImpl, signal: () => captured };
}

describe("apiUrl", () => {
  it("uses same-origin paths when no base URL is configured", () => {
    expect(apiBaseUrl()).toBe("");
    expect(apiUrl("/api/health")).toBe("/api/health");
  });
});

describe("analyzeImage", () => {
  it("POSTs images and context as JSON with the personal key only in the header", async () => {
    const result = makeAnalysisResult();
    const fetchMock = jsonFetch({ ok: true, data: result, meta: { requestId: "req-1" } });
    const input = {
      images: ["data:image/jpeg;base64,AAAA", "data:image/png;base64,BBBB"],
      context: makeContext(),
    };

    const response = await analyzeImage(input, {
      fetchImpl: fetchMock as unknown as typeof fetch,
      apiKey: `  ${TEST_KEY}  `,
    });

    expect(response.result).toEqual(result);
    expect(response.meta).toEqual({ requestId: "req-1" });
    expect(fetchMock).toHaveBeenCalledTimes(1);
    const [url, init] = fetchMock.mock.calls[0] ?? [];
    expect(url).toBe("/api/analyze");
    expect(init?.method).toBe("POST");
    expect(init?.headers).toMatchObject({
      Accept: "application/json",
      "Content-Type": "application/json",
      [API_KEY_HEADER]: TEST_KEY,
    });
    expect(String(url)).not.toContain(TEST_KEY);
    expect(JSON.parse(String(init?.body))).toEqual(input);
    expect(String(init?.body)).not.toContain(TEST_KEY);
  });

  it("omits meta when the server does not send it", async () => {
    const result = makeAnalysisResult();
    const fetchImpl = jsonFetch({ ok: true, data: result }) as unknown as typeof fetch;
    const response = await analyzeImage(
      { images: ["data:image/jpeg;base64,AAAA"], context: makeContext() },
      { fetchImpl, apiKey: TEST_KEY },
    );
    expect(response.result).toEqual(result);
    expect("meta" in response).toBe(false);
  });

  it("throws API_KEY_REQUIRED before fetching when the key is missing or blank", async () => {
    const fetchMock = vi.fn();
    for (const apiKey of [undefined, "", "   "]) {
      await expect(
        analyzeImage(
          { images: ["data:image/jpeg;base64,AAAA"], context: makeContext() },
          { fetchImpl: fetchMock as unknown as typeof fetch, ...(apiKey === undefined ? {} : { apiKey }) },
        ),
      ).rejects.toMatchObject({ code: "API_KEY_REQUIRED" });
    }
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("throws API_KEY_INVALID before fetching when the key format is malformed", async () => {
    const fetchMock = vi.fn();
    for (const apiKey of [
      "short",
      "has spaces 012345678901234567890",
      "A".repeat(201),
      "bad$chars_01234567890123456",
      "AQ. has spaces 012345678901234567890",
      `AQ.${"A".repeat(198)}`,
      `${AQ_KEY.slice(0, 20)}*${AQ_KEY.slice(21)}`,
    ]) {
      await expect(
        analyzeImage(
          { images: ["data:image/jpeg;base64,AAAA"], context: makeContext() },
          { fetchImpl: fetchMock as unknown as typeof fetch, apiKey },
        ),
      ).rejects.toMatchObject({ code: "API_KEY_INVALID" });
    }
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("accepts new-format AQ. keys (with a dot) and sends them only in the key header", async () => {
    const fetchMock = jsonFetch({ ok: true, data: makeAnalysisResult() });
    const response = await analyzeImage(
      { images: ["data:image/jpeg;base64,AAAA"], context: makeContext() },
      { fetchImpl: fetchMock as unknown as typeof fetch, apiKey: `  ${AQ_KEY}  ` },
    );
    expect(response.result.title).toBe("日式豚骨拉面");
    const [url, init] = fetchMock.mock.calls[0] ?? [];
    expect(init?.headers).toMatchObject({ [API_KEY_HEADER]: AQ_KEY });
    expect(String(url)).not.toContain(AQ_KEY);
    expect(String(init?.body)).not.toContain(AQ_KEY);
  });
});

describe("askFollowup", () => {
  it("POSTs the follow-up question, image and previous result", async () => {
    const answer: FollowupResult = {
      answer: "汤底由猪骨长时间熬制而成。",
      followUpSuggestions: ["还有别的推荐吗？"],
      language: "zh-CN",
    };
    const fetchMock = jsonFetch({ ok: true, data: answer });
    const previousResult = makeAnalysisResult();
    const input = {
      images: ["data:image/jpeg;base64,AAAA", "data:image/png;base64,BBBB"],
      previousResult,
      question: "汤底是怎么做的？",
      context: makeContext(),
    };

    const response = await askFollowup(input, {
      fetchImpl: fetchMock as unknown as typeof fetch,
      apiKey: TEST_KEY,
    });

    expect(response.answer).toEqual(answer);
    const [url, init] = fetchMock.mock.calls[0] ?? [];
    expect(url).toBe("/api/followup");
    expect(init?.method).toBe("POST");
    expect(init?.headers).toMatchObject({ [API_KEY_HEADER]: TEST_KEY });
    expect(JSON.parse(String(init?.body))).toEqual(input);
    expect(String(init?.body)).not.toContain(TEST_KEY);
  });

  it("requires a key before fetching", async () => {
    const fetchMock = vi.fn();
    await expect(
      askFollowup(
        {
          images: ["data:image/jpeg;base64,AAAA"],
          previousResult: makeAnalysisResult(),
          question: "这道菜辣吗？",
          context: makeContext(),
        },
        { fetchImpl: fetchMock as unknown as typeof fetch, apiKey: "" },
      ),
    ).rejects.toMatchObject({ code: "API_KEY_REQUIRED" });
    expect(fetchMock).not.toHaveBeenCalled();
  });
});

describe("translateStaffMessage", () => {
  it("POSTs the message, previous result and context with the key only in the header", async () => {
    const translation = {
      languageCode: "ja-JP",
      languageName: "日语",
      localText: "ピーナッツアレルギーがあります。この料理にピーナッツは入っていますか？",
    };
    const fetchMock = jsonFetch({ ok: true, data: translation, meta: { requestId: "req-staff" } });
    const input = {
      previousResult: makeAnalysisResult(),
      message: "我对花生过敏，请确认这道菜不含花生。",
      context: makeContext(),
    };
    const response = await translateStaffMessage(input, {
      fetchImpl: fetchMock as unknown as typeof fetch,
      apiKey: TEST_KEY,
    });
    expect(response.translation).toEqual(translation);
    expect(response.meta).toEqual({ requestId: "req-staff" });
    const [url, init] = fetchMock.mock.calls[0] ?? [];
    expect(url).toBe("/api/staff-message");
    expect(init?.method).toBe("POST");
    expect(init?.headers).toMatchObject({
      Accept: "application/json",
      "Content-Type": "application/json",
      [API_KEY_HEADER]: TEST_KEY,
    });
    expect(JSON.parse(String(init?.body))).toEqual(input);
    expect(String(url)).not.toContain(TEST_KEY);
    expect(String(init?.body)).not.toContain(TEST_KEY);
  });

  it("requires a valid key before fetching", async () => {
    const fetchMock = vi.fn();
    await expect(
      translateStaffMessage(
        { previousResult: makeAnalysisResult(), message: "这个多少钱？", context: makeContext() },
        { fetchImpl: fetchMock as unknown as typeof fetch, apiKey: "" },
      ),
    ).rejects.toMatchObject({ code: "API_KEY_REQUIRED" });
    await expect(
      translateStaffMessage(
        { previousResult: makeAnalysisResult(), message: "这个多少钱？", context: makeContext() },
        { fetchImpl: fetchMock as unknown as typeof fetch, apiKey: "short" },
      ),
    ).rejects.toMatchObject({ code: "API_KEY_INVALID" });
    expect(fetchMock).not.toHaveBeenCalled();
  });
});

describe("verifyApiKey", () => {
  it("GETs /api/verify-key with the key only in the header and no request body", async () => {
    const fetchMock = jsonFetch({ ok: true, data: { valid: true } });
    const result = await verifyApiKey(` ${TEST_KEY} `, {
      fetchImpl: fetchMock as unknown as typeof fetch,
    });
    expect(result).toEqual({ valid: true });
    const [url, init] = fetchMock.mock.calls[0] ?? [];
    expect(url).toBe("/api/verify-key");
    expect(init?.method).toBe("GET");
    expect(init?.headers).toMatchObject({ [API_KEY_HEADER]: TEST_KEY });
    expect(init?.headers).not.toHaveProperty("Content-Type");
    expect(init?.body).toBeUndefined();
  });

  it("accepts new-format AQ. keys and sends them in the header", async () => {
    const fetchMock = jsonFetch({ ok: true, data: { valid: true } });
    const result = await verifyApiKey(` ${AQ_KEY}\t`, {
      fetchImpl: fetchMock as unknown as typeof fetch,
    });
    expect(result).toEqual({ valid: true });
    const [url, init] = fetchMock.mock.calls[0] ?? [];
    expect(url).toBe("/api/verify-key");
    expect(init?.method).toBe("GET");
    expect(init?.headers).toMatchObject({ [API_KEY_HEADER]: AQ_KEY });
    expect(init?.body).toBeUndefined();
  });

  it("validates the key before fetching and maps server rejections", async () => {
    const fetchMock = vi.fn();
    await expect(
      verifyApiKey("", { fetchImpl: fetchMock as unknown as typeof fetch }),
    ).rejects.toMatchObject({ code: "API_KEY_REQUIRED" });
    await expect(
      verifyApiKey("bad key with spaces 0123456789", { fetchImpl: fetchMock as unknown as typeof fetch }),
    ).rejects.toMatchObject({ code: "API_KEY_INVALID" });
    expect(fetchMock).not.toHaveBeenCalled();

    const rejecting = jsonFetch(
      { ok: false, error: { code: "API_KEY_INVALID", message: "API 密钥无效或无权使用 Gemini 服务，请检查密钥后重试。" } },
      401,
    );
    await expect(
      verifyApiKey(TEST_KEY, { fetchImpl: rejecting as unknown as typeof fetch }),
    ).rejects.toMatchObject({ code: "API_KEY_INVALID", status: 401 });
  });
});

describe("fetchHealth and fetchPublicConfig", () => {
  it("GETs /api/health without a request body", async () => {
    const fetchMock = jsonFetch({ ok: true, data: { status: "ok", time: "2027-01-01T00:00:00.000Z" } });
    const health = await fetchHealth({ fetchImpl: fetchMock as unknown as typeof fetch });
    expect(health).toEqual({ status: "ok", time: "2027-01-01T00:00:00.000Z" });
    const [url, init] = fetchMock.mock.calls[0] ?? [];
    expect(url).toBe("/api/health");
    expect(init?.method).toBe("GET");
    expect(init?.headers).not.toHaveProperty("Content-Type");
    expect(init?.body).toBeUndefined();
  });

  it("GETs /api/config and merges the remote values over defaults", async () => {
    const fetchMock = jsonFetch({ ok: true, data: { maxImageBytes: 1_500_000 } });
    const config = await fetchPublicConfig({ fetchImpl: fetchMock as unknown as typeof fetch });
    expect(config).toEqual({ ...DEFAULT_PUBLIC_CONFIG, maxImageBytes: 1_500_000 });
    expect(config.maxImages).toBe(4);
    expect(config).not.toHaveProperty("dailyRequestLimit");
    expect(fetchMock.mock.calls[0]?.[0]).toBe("/api/config");
  });
});

describe("error handling", () => {
  it("throws ApiClientError with code, status, message and retryAfterSeconds from error envelopes", async () => {
    const fetchImpl = jsonFetch(
      {
        ok: false,
        error: { code: "RATE_LIMITED", message: "操作太频繁了，请稍等片刻再试。", retryAfterSeconds: 30 },
      },
      429,
    ) as unknown as typeof fetch;

    let caught: unknown;
    try {
      await analyzeImage(
        { images: ["data:image/jpeg;base64,AAAA"], context: makeContext() },
        { fetchImpl, apiKey: TEST_KEY },
      );
    } catch (error) {
      caught = error;
    }

    expect(caught).toBeInstanceOf(ApiClientError);
    const clientError = caught as ApiClientError;
    expect(clientError.code).toBe("RATE_LIMITED");
    expect(clientError.status).toBe(429);
    expect(clientError.retryAfterSeconds).toBe(30);
    expect(clientError.message).toBe("操作太频繁了，请稍等片刻再试。");
  });

  it("maps a non-JSON response to BAD_RESPONSE", async () => {
    const fetchImpl = vi.fn(async () => ({
      ok: false,
      status: 502,
      json: async () => {
        throw new SyntaxError("Unexpected token <");
      },
    })) as unknown as typeof fetch;
    await expect(fetchHealth({ fetchImpl })).rejects.toMatchObject({ code: "BAD_RESPONSE", status: 502 });
  });

  it("maps malformed envelopes to BAD_RESPONSE", async () => {
    const fetchImpl = jsonFetch({ ok: false, error: { code: "RATE_LIMITED" } }, 429) as unknown as typeof fetch;
    await expect(fetchHealth({ fetchImpl })).rejects.toMatchObject({ code: "BAD_RESPONSE", status: 429 });
    const oddFetch = jsonFetch({ hello: "world" }) as unknown as typeof fetch;
    await expect(fetchHealth({ fetchImpl: oddFetch })).rejects.toMatchObject({ code: "BAD_RESPONSE" });
  });

  it("maps fetch rejections to NETWORK_ERROR", async () => {
    const fetchImpl = vi.fn(async () => {
      throw new TypeError("Failed to fetch");
    }) as unknown as typeof fetch;
    await expect(
      analyzeImage({ images: ["x"], context: makeContext() }, { fetchImpl, apiKey: TEST_KEY }),
    ).rejects.toMatchObject({
      code: "NETWORK_ERROR",
    });
  });

  it("times out slow requests and maps them to TIMEOUT", async () => {
    vi.useFakeTimers();
    try {
      const { fetchImpl } = hangingFetch();
      const promise = fetchHealth({ fetchImpl, timeoutMs: 8_000 });
      const assertion = expect(promise).rejects.toMatchObject({ code: "TIMEOUT" });
      await vi.advanceTimersByTimeAsync(8_000);
      await assertion;
    } finally {
      vi.useRealTimers();
    }
  });

  it("maps an already-aborted outer signal to ABORTED", async () => {
    const controller = new AbortController();
    controller.abort();
    const { fetchImpl } = hangingFetch();
    await expect(fetchHealth({ fetchImpl, signal: controller.signal })).rejects.toMatchObject({ code: "ABORTED" });
  });

  it("maps an outer abort during the request to ABORTED", async () => {
    const controller = new AbortController();
    const { fetchImpl } = hangingFetch();
    const promise = fetchHealth({ fetchImpl, signal: controller.signal, timeoutMs: 60_000 });
    const assertion = expect(promise).rejects.toMatchObject({ code: "ABORTED" });
    controller.abort();
    await assertion;
  });
});

describe("mergePublicConfig", () => {
  it("returns defaults for missing config", () => {
    expect(mergePublicConfig(null)).toEqual(DEFAULT_PUBLIC_CONFIG);
    expect(mergePublicConfig(undefined)).toEqual(DEFAULT_PUBLIC_CONFIG);
  });

  it("keeps valid remote overrides and falls back per field", () => {
    const remote = {
      appName: "Test App",
      version: "9.9.9",
      maxImageBytes: 1_200_000,
      targetLanguages: [
        { code: "zh-CN", label: "简体中文" },
        { code: "ja", label: "日本語" },
      ],
      image: { ...DEFAULT_PUBLIC_CONFIG.image, defaultMaxDimension: 1600, jpegQuality: 0.75 },
    } as Partial<PublicConfig>;

    const merged = mergePublicConfig(remote);
    expect(merged.appName).toBe("Test App");
    expect(merged.version).toBe("9.9.9");
    expect(merged.maxImageBytes).toBe(1_200_000);
    expect(merged.maxImages).toBe(DEFAULT_PUBLIC_CONFIG.maxImages);
    expect(merged).not.toHaveProperty("dailyRequestLimit");
    expect(merged.targetLanguages).toHaveLength(2);
    expect(merged.image.defaultMaxDimension).toBe(1600);
    expect(merged.image.jpegQuality).toBe(0.75);
    expect(merged.image.highDetailMaxDimension).toBe(DEFAULT_PUBLIC_CONFIG.image.highDetailMaxDimension);
    expect(merged.maxQuestionLength).toBe(DEFAULT_PUBLIC_CONFIG.maxQuestionLength);
    expect(merged.aiDisclosure).toBe(DEFAULT_PUBLIC_CONFIG.aiDisclosure);
  });

  it("ignores invalid values field by field", () => {
    const remote = {
      appName: "",
      version: 123,
      maxImageBytes: -5,
      maxQuestionLength: 0,
      targetLanguages: [],
      image: { defaultMaxDimension: 0, highDetailMaxDimension: "big", jpegQuality: -1 },
    } as unknown as Partial<PublicConfig>;

    const merged = mergePublicConfig(remote);
    expect(merged.appName).toBe(DEFAULT_PUBLIC_CONFIG.appName);
    expect(merged.version).toBe(DEFAULT_PUBLIC_CONFIG.version);
    expect(merged.maxImageBytes).toBe(DEFAULT_PUBLIC_CONFIG.maxImageBytes);
    expect(merged.maxQuestionLength).toBe(DEFAULT_PUBLIC_CONFIG.maxQuestionLength);
    expect(merged).not.toHaveProperty("dailyRequestLimit");
    expect(merged.targetLanguages).toEqual(DEFAULT_PUBLIC_CONFIG.targetLanguages);
    expect(merged.image).toEqual(DEFAULT_PUBLIC_CONFIG.image);
  });

  it("drops malformed language entries but keeps valid ones", () => {
    const remote = {
      targetLanguages: [{ code: "zh-CN", label: "简体中文" }, null, { code: 1, label: "坏数据" }],
    } as unknown as Partial<PublicConfig>;
    const merged = mergePublicConfig(remote);
    expect(merged.targetLanguages).toEqual([{ code: "zh-CN", label: "简体中文" }]);
  });
});
