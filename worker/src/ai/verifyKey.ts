import { DEFAULT_REQUEST_TIMEOUT_MS } from "../config";
import { VisionProviderError } from "./errors";
import { GEMINI_MESSAGES, quotaErrorMessage, readGeminiErrorInfo, redactSecret } from "./geminiHttp";

export interface VerifyGeminiKeyOptions {
  apiKey: string;
  model: string;
  baseUrl: string;
  timeoutMs?: number;
  fetchImpl?: typeof fetch;
}

function describeError(error: unknown): string {
  if (error instanceof Error) return `${error.name}: ${error.message}`.slice(0, 300);
  return String(error).slice(0, 300);
}

/**
 * Verifies a personal Gemini API key with `GET /v1beta/models/{model}` (no image tokens consumed).
 * Resolves when Gemini accepts the key; throws VisionProviderError with a user-safe Chinese message otherwise.
 */
export async function verifyGeminiApiKey(options: VerifyGeminiKeyOptions): Promise<void> {
  const apiKey = options.apiKey;
  const baseUrl = options.baseUrl.replace(/\/+$/, "");
  const modelPath = options.model
    .split("/")
    .map(encodeURIComponent)
    .join("/");
  const url = `${baseUrl}/v1beta/models/${modelPath}`;
  const fetchImpl = options.fetchImpl ?? ((input, init) => globalThis.fetch(input, init));

  const controller = new AbortController();
  let timedOut = false;
  const timer = setTimeout(() => {
    timedOut = true;
    controller.abort();
  }, options.timeoutMs ?? DEFAULT_REQUEST_TIMEOUT_MS);

  let response: Response;
  try {
    response = await fetchImpl(url, {
      method: "GET",
      headers: { "x-goog-api-key": apiKey },
      signal: controller.signal,
    });
  } catch (error) {
    clearTimeout(timer);
    if (timedOut) {
      throw new VisionProviderError("AI_TIMEOUT", GEMINI_MESSAGES.timeout, {
        cause: error,
        upstreamDetail: "Gemini key verification timed out",
      });
    }
    throw new VisionProviderError("AI_UNAVAILABLE", GEMINI_MESSAGES.unavailable, {
      cause: error,
      upstreamDetail: redactSecret(describeError(error), apiKey),
    });
  }
  clearTimeout(timer);

  if (response.ok) return;

  const info = await readGeminiErrorInfo(response);
  const detail = redactSecret(info.message, apiKey);
  if (response.status === 429) {
    throw new VisionProviderError("QUOTA_EXCEEDED", quotaErrorMessage(info), {
      upstreamStatus: 429,
      upstreamDetail: detail,
      retryAfterSeconds: info.retryAfterSeconds,
    });
  }
  if (info.apiKeyInvalid) {
    throw new VisionProviderError("API_KEY_INVALID", GEMINI_MESSAGES.invalidKey, {
      upstreamStatus: response.status,
      upstreamDetail: detail,
    });
  }
  throw new VisionProviderError("AI_UNAVAILABLE", GEMINI_MESSAGES.unavailable, {
    upstreamStatus: response.status,
    upstreamDetail: detail,
  });
}
