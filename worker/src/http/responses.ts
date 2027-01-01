import type { ApiError, ApiErrorCode, ApiMeta } from "@look-understand/shared";

/** Single source of truth for HTTP status and user-facing Chinese message per error code. */
export const API_ERROR_DEFINITIONS: Record<ApiErrorCode, { status: number; message: string }> = {
  INVALID_REQUEST: { status: 400, message: "请求格式有误，请重新尝试。" },
  INVALID_IMAGE: { status: 400, message: "无法读取这张图片，请换一张 JPG、PNG 或 WebP 格式的照片。" },
  IMAGE_TOO_LARGE: { status: 413, message: "图片太大了，请压缩后重试。" },
  PAYLOAD_TOO_LARGE: { status: 413, message: "图片或请求内容过大，请压缩后重试。" },
  IMAGE_UNCLEAR: {
    status: 422,
    message: "这张图片不够清晰，无法可靠识别。请保持手机稳定、靠近拍摄对象，并在光线充足的环境下重试。",
  },
  RATE_LIMITED: { status: 429, message: "操作太频繁了，请稍等片刻再试。" },
  QUOTA_EXCEEDED: { status: 429, message: "你的 Gemini 密钥请求过多或额度已用完，请稍后再试。" },
  API_KEY_REQUIRED: {
    status: 401,
    message: "尚未设置 Gemini API 密钥，请先在「设置 → AI 密钥」中填写。",
  },
  API_KEY_INVALID: {
    status: 401,
    message: "API 密钥无效或无权使用 Gemini 服务，请检查密钥后重试。",
  },
  AI_UNAVAILABLE: { status: 502, message: "AI 服务暂时不可用，请稍后重试。" },
  AI_TIMEOUT: { status: 504, message: "AI 响应超时了，请检查网络后重试。" },
  AI_BLOCKED: { status: 422, message: "AI 无法分析这张图片，请更换一张图片重试。" },
  AI_INVALID_RESPONSE: { status: 502, message: "AI 返回的结果不完整，请重试。" },
  NOT_FOUND: { status: 404, message: "接口不存在。" },
  INTERNAL: { status: 500, message: "服务暂时不可用，请稍后重试。" },
};

export function jsonResponse(
  body: unknown,
  status = 200,
  headers: Record<string, string> = {},
): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: {
      "content-type": "application/json; charset=utf-8",
      "cache-control": "no-store",
      ...headers,
    },
  });
}

export function successResponse<T>(data: T, meta?: ApiMeta, status = 200): Response {
  return jsonResponse(meta ? { ok: true, data, meta } : { ok: true, data }, status);
}

export function failureResponse(
  code: ApiErrorCode,
  options: { message?: string; retryAfterSeconds?: number } = {},
): Response {
  const definition = API_ERROR_DEFINITIONS[code];
  const error: ApiError = {
    code,
    message: options.message ?? definition.message,
  };
  const headers: Record<string, string> = {};
  if (options.retryAfterSeconds !== undefined) {
    error.retryAfterSeconds = Math.max(1, Math.ceil(options.retryAfterSeconds));
    if (definition.status === 429) {
      headers["retry-after"] = String(error.retryAfterSeconds);
    }
  }
  return jsonResponse({ ok: false, error }, definition.status, headers);
}
