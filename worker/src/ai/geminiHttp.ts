/** User-safe Chinese messages shared by Gemini request paths. */
export const GEMINI_MESSAGES = {
  invalidKey: "API 密钥无效或无权使用 Gemini 服务，请检查密钥后重试。",
  quota: "你的 Gemini 密钥请求过多或额度已用完，请稍后再试。",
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

/** Parses a non-2xx Gemini response body and Retry-After header. Never throws. */
export async function readGeminiErrorInfo(response: Response): Promise<GeminiErrorInfo> {
  let status = "";
  let reason = "";
  let message = "";
  try {
    const body = (await response.json()) as GeminiErrorBody;
    const error = body?.error;
    status = typeof error?.status === "string" ? error.status : "";
    reason = readReason(error?.details);
    const rawMessage = typeof error?.message === "string" ? error.message : "";
    message = [status, rawMessage].filter(Boolean).join(": ").slice(0, 400);
  } catch {
    // Non-JSON error body — ignore.
  }

  let retryAfterSeconds: number | undefined;
  const header = response.headers.get("retry-after");
  if (header) {
    const seconds = Number(header);
    if (Number.isFinite(seconds) && seconds > 0) {
      retryAfterSeconds = Math.min(3600, Math.ceil(seconds));
    }
  }

  const apiKeyInvalid =
    response.status === 401 ||
    response.status === 403 ||
    status === "API_KEY_INVALID" ||
    reason === "API_KEY_INVALID" ||
    /API_KEY_INVALID|API key not valid/i.test(message);

  return { message, apiKeyInvalid, retryAfterSeconds };
}

/** Removes any accidental echo of the user's key before a detail is logged or attached to an error. */
export function redactSecret(text: string, secret: string): string {
  if (!secret || !text) return text;
  return text.split(secret).join("[redacted]");
}
