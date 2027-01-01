import {
  API_KEY_HEADER,
  DEFAULT_PUBLIC_CONFIG,
  isValidApiKeyFormat,
  normalizeApiKey,
  type AnalysisResult,
  type ApiErrorCode,
  type ApiMeta,
  type FollowupResult,
  type HealthStatus,
  type PublicConfig,
  type StaffMessageResult,
  type UserContext,
  type VerifyKeyResult,
} from "@look-understand/shared";

export type ClientErrorCode = ApiErrorCode | "NETWORK_ERROR" | "TIMEOUT" | "ABORTED" | "BAD_RESPONSE";

/** Error raised by the API client. `message` is always user-safe Simplified Chinese. */
export class ApiClientError extends Error {
  readonly code: ClientErrorCode;
  readonly status?: number;
  readonly retryAfterSeconds?: number;

  constructor(
    code: ClientErrorCode,
    message: string,
    options: { status?: number; retryAfterSeconds?: number } = {},
  ) {
    super(message);
    this.name = "ApiClientError";
    this.code = code;
    this.status = options.status;
    this.retryAfterSeconds = options.retryAfterSeconds;
  }
}

export interface RequestOptions {
  fetchImpl?: typeof fetch;
  timeoutMs?: number;
  signal?: AbortSignal;
}

/** Options for AI routes that must carry the user's personal Gemini key header. */
export interface ApiKeyRequestOptions extends RequestOptions {
  apiKey?: string;
}

const API_KEY_REQUIRED_MESSAGE = "尚未设置 Gemini API 密钥，请先在「设置 → AI 密钥」中填写。";
const API_KEY_INVALID_MESSAGE = "API 密钥无效或无权使用 Gemini 服务，请检查密钥后重试。";

/**
 * Validates the personal key locally and returns the trimmed value for the request header.
 * Throws before any network call when the key is missing or malformed; the key is never put in bodies/URLs.
 */
function requireApiKey(apiKey: string | undefined): string {
  const normalized = normalizeApiKey(apiKey ?? "");
  if (!normalized) throw new ApiClientError("API_KEY_REQUIRED", API_KEY_REQUIRED_MESSAGE);
  if (!isValidApiKeyFormat(normalized)) throw new ApiClientError("API_KEY_INVALID", API_KEY_INVALID_MESSAGE);
  return normalized;
}

const ENV_BASE_URL = (import.meta.env.VITE_API_BASE_URL as string | undefined) ?? "";

/** Base URL for API calls; empty in same-origin deployments (dev proxy / Pages proxy). */
export function apiBaseUrl(): string {
  return ENV_BASE_URL.trim().replace(/\/+$/, "");
}

export function apiUrl(path: string): string {
  return `${apiBaseUrl()}${path}`;
}

/** Must stay above the Worker's 90s Gemini timeout budget so server error responses arrive first. */
const DEFAULT_TIMEOUT_MS = 130_000;

interface RawErrorBody {
  ok?: unknown;
  error?: { code?: unknown; message?: unknown; retryAfterSeconds?: unknown };
}

async function requestJson<T>(
  path: string,
  init: RequestInit,
  options: RequestOptions = {},
): Promise<{ data: T; meta?: ApiMeta }> {
  const fetchImpl = options.fetchImpl ?? ((input, init2) => globalThis.fetch(input, init2));
  const timeoutMs = options.timeoutMs ?? DEFAULT_TIMEOUT_MS;
  const controller = new AbortController();
  let timedOut = false;
  const timer = setTimeout(() => {
    timedOut = true;
    controller.abort();
  }, timeoutMs);
  const handleOuterAbort = () => controller.abort();
  if (options.signal) {
    if (options.signal.aborted) controller.abort();
    else options.signal.addEventListener("abort", handleOuterAbort);
  }

  try {
    let response: Response;
    try {
      response = await fetchImpl(apiUrl(path), {
        ...init,
        headers: {
          Accept: "application/json",
          ...(init.body !== undefined ? { "Content-Type": "application/json" } : {}),
          ...(init.headers ?? {}),
        },
        signal: controller.signal,
      });
    } catch (error) {
      if (options.signal?.aborted) throw new ApiClientError("ABORTED", "请求已取消。");
      if (timedOut) throw new ApiClientError("TIMEOUT", "请求超时了，请检查网络后重试。");
      void error;
      throw new ApiClientError("NETWORK_ERROR", "网络连接失败，请检查网络后重试。");
    }

    let payload: unknown;
    try {
      payload = await response.json();
    } catch {
      throw new ApiClientError("BAD_RESPONSE", "服务返回了无法识别的内容，请稍后重试。", {
        status: response.status,
      });
    }

    if (payload && typeof payload === "object" && (payload as { ok?: unknown }).ok === true) {
      const success = payload as { data: T; meta?: ApiMeta };
      const result: { data: T; meta?: ApiMeta } = { data: success.data };
      if (success.meta) result.meta = success.meta;
      return result;
    }

    const failure = (payload ?? {}) as RawErrorBody;
    const failureError = failure.error;
    if (failureError && typeof failureError.code === "string" && typeof failureError.message === "string") {
      const errorOptions: { status?: number; retryAfterSeconds?: number } = { status: response.status };
      if (typeof failureError.retryAfterSeconds === "number") errorOptions.retryAfterSeconds = failureError.retryAfterSeconds;
      throw new ApiClientError(failureError.code as ClientErrorCode, failureError.message, errorOptions);
    }
    throw new ApiClientError("BAD_RESPONSE", "服务返回了无法识别的内容，请稍后重试。", {
      status: response.status,
    });
  } finally {
    clearTimeout(timer);
    options.signal?.removeEventListener("abort", handleOuterAbort);
  }
}

function isFinitePositive(value: unknown): value is number {
  return typeof value === "number" && Number.isFinite(value) && value > 0;
}

/** Merges partial/remote public config over safe local defaults. */
export function mergePublicConfig(remote: Partial<PublicConfig> | null | undefined): PublicConfig {
  if (!remote || typeof remote !== "object") return DEFAULT_PUBLIC_CONFIG;
  const languages =
    Array.isArray(remote.targetLanguages) && remote.targetLanguages.length > 0
      ? remote.targetLanguages.filter((item) => item && typeof item.code === "string" && typeof item.label === "string")
      : DEFAULT_PUBLIC_CONFIG.targetLanguages;
  const image = remote.image ?? DEFAULT_PUBLIC_CONFIG.image;
  return {
    appName: typeof remote.appName === "string" && remote.appName ? remote.appName : DEFAULT_PUBLIC_CONFIG.appName,
    version: typeof remote.version === "string" && remote.version ? remote.version : DEFAULT_PUBLIC_CONFIG.version,
    targetLanguages: languages.length > 0 ? languages : DEFAULT_PUBLIC_CONFIG.targetLanguages,
    defaultTargetLanguage:
      typeof remote.defaultTargetLanguage === "string" && remote.defaultTargetLanguage
        ? remote.defaultTargetLanguage
        : DEFAULT_PUBLIC_CONFIG.defaultTargetLanguage,
    maxImageBytes: isFinitePositive(remote.maxImageBytes) ? remote.maxImageBytes : DEFAULT_PUBLIC_CONFIG.maxImageBytes,
    maxImages: isFinitePositive(remote.maxImages) ? Math.floor(remote.maxImages) : DEFAULT_PUBLIC_CONFIG.maxImages,
    maxQuestionLength: isFinitePositive(remote.maxQuestionLength)
      ? remote.maxQuestionLength
      : DEFAULT_PUBLIC_CONFIG.maxQuestionLength,
    image: {
      defaultMaxDimension: isFinitePositive(image?.defaultMaxDimension)
        ? image.defaultMaxDimension
        : DEFAULT_PUBLIC_CONFIG.image.defaultMaxDimension,
      highDetailMaxDimension: isFinitePositive(image?.highDetailMaxDimension)
        ? image.highDetailMaxDimension
        : DEFAULT_PUBLIC_CONFIG.image.highDetailMaxDimension,
      jpegQuality: isFinitePositive(image?.jpegQuality) ? image.jpegQuality : DEFAULT_PUBLIC_CONFIG.image.jpegQuality,
      highDetailJpegQuality: isFinitePositive(image?.highDetailJpegQuality)
        ? image.highDetailJpegQuality
        : DEFAULT_PUBLIC_CONFIG.image.highDetailJpegQuality,
      cameraJpegQuality: isFinitePositive(image?.cameraJpegQuality)
        ? image.cameraJpegQuality
        : DEFAULT_PUBLIC_CONFIG.image.cameraJpegQuality,
      maxUploadBytes: isFinitePositive(image?.maxUploadBytes)
        ? image.maxUploadBytes
        : DEFAULT_PUBLIC_CONFIG.image.maxUploadBytes,
    },
    aiDisclosure:
      typeof remote.aiDisclosure === "string" && remote.aiDisclosure
        ? remote.aiDisclosure
        : DEFAULT_PUBLIC_CONFIG.aiDisclosure,
  };
}

export async function fetchPublicConfig(options: RequestOptions = {}): Promise<PublicConfig> {
  const { data } = await requestJson<Partial<PublicConfig>>(
    "/api/config",
    { method: "GET" },
    { timeoutMs: 8_000, ...options },
  );
  return mergePublicConfig(data);
}

export interface AnalyzeInput {
  images: string[];
  context: UserContext;
}

export async function analyzeImage(
  input: AnalyzeInput,
  options: ApiKeyRequestOptions = {},
): Promise<{ result: AnalysisResult; meta?: ApiMeta }> {
  const { apiKey, ...requestOptions } = options;
  const { data, meta } = await requestJson<AnalysisResult>(
    "/api/analyze",
    {
      method: "POST",
      body: JSON.stringify(input),
      headers: { [API_KEY_HEADER]: requireApiKey(apiKey) },
    },
    requestOptions,
  );
  return meta ? { result: data, meta } : { result: data };
}

export interface FollowupInput {
  images: string[];
  previousResult: AnalysisResult;
  question: string;
  context: UserContext;
}

export async function askFollowup(
  input: FollowupInput,
  options: ApiKeyRequestOptions = {},
): Promise<{ answer: FollowupResult; meta?: ApiMeta }> {
  const { apiKey, ...requestOptions } = options;
  const { data, meta } = await requestJson<FollowupResult>(
    "/api/followup",
    {
      method: "POST",
      body: JSON.stringify(input),
      headers: { [API_KEY_HEADER]: requireApiKey(apiKey) },
    },
    requestOptions,
  );
  return meta ? { answer: data, meta } : { answer: data };
}

export interface StaffMessageInput {
  previousResult: AnalysisResult;
  message: string;
  context: UserContext;
}

/** Translates a short user message (in the app language) into the local language for showing to staff. */
export async function translateStaffMessage(
  input: StaffMessageInput,
  options: ApiKeyRequestOptions = {},
): Promise<{ translation: StaffMessageResult; meta?: ApiMeta }> {
  const { apiKey, ...requestOptions } = options;
  const { data, meta } = await requestJson<StaffMessageResult>(
    "/api/staff-message",
    {
      method: "POST",
      body: JSON.stringify(input),
      headers: { [API_KEY_HEADER]: requireApiKey(apiKey) },
    },
    requestOptions,
  );
  return meta ? { translation: data, meta } : { translation: data };
}

/** Lightweight key check against GET /api/verify-key (no image tokens consumed). */
export async function verifyApiKey(
  apiKey: string,
  options: RequestOptions = {},
): Promise<VerifyKeyResult> {
  const { data } = await requestJson<VerifyKeyResult>(
    "/api/verify-key",
    { method: "GET", headers: { [API_KEY_HEADER]: requireApiKey(apiKey) } },
    options,
  );
  return data;
}

export async function fetchHealth(options: RequestOptions = {}): Promise<HealthStatus> {
  const { data } = await requestJson<HealthStatus>(
    "/api/health",
    { method: "GET" },
    { timeoutMs: 8_000, ...options },
  );
  return data;
}
