/** User-safe Chinese messages shared by Gemini request paths. */
export const GEMINI_MESSAGES = {
  invalidKey: "API 密钥无效或无权使用 Gemini 服务，请检查密钥后重试。",
  quota: "你的 Gemini 密钥请求过多或额度已用完，请稍后再试。",
  quotaRate: "Gemini 密钥的请求频率已达上限，请稍后再试。",
  quotaDaily: "你的 Gemini 密钥今日额度已用完，请等待配额重置，或在 Google AI Studio 检查套餐与账单设置。",
  unavailable: "AI 服务暂时不可用，请稍后重试。",
  busy: "AI 服务当前繁忙，请稍后重试。",
  timeout: "AI 响应超时了，请稍后重试。",
} as const;

export interface GeminiErrorInfo {
  /** Upstream diagnostic summary (internal only; never sent verbatim to the client). */
  message: string;
  /** True when the response indicates the supplied API key was rejected or lacks access. */
  apiKeyInvalid: boolean;
  retryAfterSeconds?: number;
  /** Google quota identifiers (e.g. GenerateRequestsPerDayPerProjectPerModel-FreeTier); diagnostics only. */
  quotaIds: string[];
}

interface GeminiErrorBody {
  error?: {
    message?: string;
    status?: string;
    details?: unknown;
  };
}

function readReason(details: unknown): string {
  if (!Array.isArray(details)) return "";
  for (const detail of details) {
    if (detail && typeof detail === "object") {
      const reason = (detail as { reason?: unknown }).reason;
      if (typeof reason === "string" && reason) return reason;
    }
  }
  return "";
}

function asRecord(value: unknown): Record<string, unknown> | undefined {
  return value && typeof value === "object" ? (value as Record<string, unknown>) : undefined;
}

/** Gemini RetryInfo details look like `{ retryDelay: "34s" }` and often accompany 429s without Retry-After. */
function readRetryDelaySeconds(details: unknown): number | undefined {
  if (!Array.isArray(details)) return undefined;
  for (const detail of details) {
    const raw = asRecord(detail)?.retryDelay;
    if (typeof raw !== "string") continue;
    const match = /^(\d+(?:\.\d+)?)s$/i.exec(raw.trim());
    if (!match) continue;
    const seconds = Number(match[1]);
    if (Number.isFinite(seconds) && seconds > 0) return Math.min(3600, Math.ceil(seconds));
  }
  return undefined;
}

function readQuotaIds(details: unknown): string[] {
  if (!Array.isArray(details)) return [];
  const ids = new Set<string>();
  for (const detail of details) {
    const violations = asRecord(detail)?.violations;
    if (!Array.isArray(violations)) continue;
    for (const violation of violations) {
      const quotaId = asRecord(violation)?.quotaId;
      if (typeof quotaId === "string" && quotaId.trim()) ids.add(quotaId.trim().slice(0, 100));
    }
  }
  return [...ids].slice(0, 4);
}

/** Parses a non-2xx Gemini response body, Retry-After header, and RetryInfo/quota details. Never throws. */
export async function readGeminiErrorInfo(response: Response): Promise<GeminiErrorInfo> {
  let status = "";
  let reason = "";
  let rawMessage = "";
  let details: unknown;
  try {
    const body = (await response.json()) as GeminiErrorBody;
    const error = body?.error;
    status = typeof error?.status === "string" ? error.status : "";
    details = error?.details;
    reason = readReason(details);
    rawMessage = typeof error?.message === "string" ? error.message : "";
  } catch {
    // Non-JSON error body — ignore.
  }

  const quotaIds = readQuotaIds(details);
  const baseMessage = [status, rawMessage].filter(Boolean).join(": ").slice(0, 350);
  const message = quotaIds.length > 0 ? `${baseMessage} [quota: ${quotaIds.join(", ")}]`.slice(0, 600) : baseMessage;

  let retryAfterSeconds: number | undefined;
  const header = response.headers.get("retry-after");
  if (header) {
    const seconds = Number(header);
    if (Number.isFinite(seconds) && seconds > 0) {
      retryAfterSeconds = Math.min(3600, Math.ceil(seconds));
    }
  }
  if (retryAfterSeconds === undefined) {
    retryAfterSeconds = readRetryDelaySeconds(details);
  }

  const apiKeyInvalid =
    response.status === 401 ||
    response.status === 403 ||
    status === "API_KEY_INVALID" ||
    reason === "API_KEY_INVALID" ||
    /API_KEY_INVALID|API key not valid/i.test(baseMessage);

  return { message, apiKeyInvalid, retryAfterSeconds, quotaIds };
}

/** Chooses a more actionable user message for Gemini 429s based on quotaId/metric clues. */
export function quotaErrorMessage(info: GeminiErrorInfo): string {
  const ids = info.quotaIds.join(" ").toLowerCase();
  const text = info.message.toLowerCase();
  if (/perday|per_day|daily/.test(ids) || /per day|daily quota|free tier.*day/.test(text)) {
    return GEMINI_MESSAGES.quotaDaily;
  }
  if (/perminute|per_minute|persecond|per_second|perhour|per_hour/.test(ids) || /per minute|per second|rate limit/.test(text)) {
    return GEMINI_MESSAGES.quotaRate;
  }
  return GEMINI_MESSAGES.quota;
}

/** Removes any accidental echo of the user's key before a detail is logged or attached to an error. */
export function redactSecret(text: string, secret: string): string {
  if (!secret || !text) return text;
  return text.split(secret).join("[redacted]");
}
