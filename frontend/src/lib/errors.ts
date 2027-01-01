import { ApiClientError } from "./api";
import { formatWait } from "./format";

export interface UserFacingError {
  code: string;
  /** Primary message shown to the user (Simplified Chinese). */
  message: string;
  /** Optional secondary hint, e.g. how long to wait. */
  hint?: string;
  retryable: boolean;
}

const NON_RETRYABLE_CODES = new Set([
  "INVALID_REQUEST",
  "INVALID_IMAGE",
  "IMAGE_TOO_LARGE",
  "PAYLOAD_TOO_LARGE",
  "IMAGE_UNCLEAR",
  "AI_BLOCKED",
  "API_KEY_REQUIRED",
  "API_KEY_INVALID",
]);

const FALLBACK_MESSAGES: Record<string, string> = {
  INVALID_REQUEST: "请求格式有误，请重新尝试。",
  INVALID_IMAGE: "无法读取这张图片，请换一张 JPG、PNG 或 WebP 格式的照片。",
  IMAGE_TOO_LARGE: "图片太大了，请压缩后重试。",
  PAYLOAD_TOO_LARGE: "图片或请求内容过大，请压缩后重试。",
  IMAGE_UNCLEAR: "这张图片不够清晰，无法可靠识别。请保持手机稳定、靠近拍摄对象，并在光线充足的环境下重试。",
  RATE_LIMITED: "操作太频繁了，请稍等片刻再试。",
  QUOTA_EXCEEDED: "你的 Gemini 密钥请求过多或额度已用完，请稍后再试。",
  API_KEY_REQUIRED: "尚未设置 Gemini API 密钥，请先在「设置 → AI 密钥」中填写。",
  API_KEY_INVALID: "API 密钥无效或无权使用 Gemini 服务，请检查密钥后重试。",
  AI_UNAVAILABLE: "AI 服务暂时不可用，请稍后重试。",
  AI_TIMEOUT: "AI 响应超时了，请稍后重试。",
  AI_BLOCKED: "AI 无法分析这张图片，请更换一张图片重试。",
  AI_INVALID_RESPONSE: "AI 返回的结果不完整，请重试。",
  NOT_FOUND: "接口不存在。",
  INTERNAL: "服务暂时不可用，请稍后重试。",
};

/**
 * Converts any thrown value into a user-facing Chinese message with a retry hint.
 * Server-provided messages are already user-safe Chinese; network/timeout errors are mapped locally.
 */
export function describeError(
  error: unknown,
  kind: "analyze" | "followup" | "staff" = "analyze",
): UserFacingError {
  if (error instanceof ApiClientError) {
    switch (error.code) {
      case "NETWORK_ERROR":
        return { code: error.code, message: error.message, retryable: true };
      case "TIMEOUT":
        return {
          code: error.code,
          message: error.message,
          hint:
            kind === "staff"
              ? "生成沟通卡可能需要一点时间，请确认网络稳定后重试。"
              : kind === "followup"
                ? "追问可能需要一点时间，请确认网络稳定后重试。"
                : "图片分析可能需要一点时间，请确认网络稳定后重试。",
          retryable: true,
        };
      case "ABORTED":
        return { code: error.code, message: error.message, retryable: true };
      case "BAD_RESPONSE":
        return { code: error.code, message: error.message, retryable: true };
      default:
        break;
    }

    const code: string = error.code;
    const message = error.message || FALLBACK_MESSAGES[code] || "出了点问题，请稍后重试。";
    const retryable = !NON_RETRYABLE_CODES.has(code);
    const result: UserFacingError = { code, message, retryable };
    if ((code === "RATE_LIMITED" || code === "QUOTA_EXCEEDED") && error.retryAfterSeconds) {
      result.hint = `请约 ${formatWait(error.retryAfterSeconds)} 后重试。`;
    } else if (code === "API_KEY_REQUIRED" || code === "API_KEY_INVALID") {
      result.hint = "请前往「设置 → AI 密钥」检查密钥后重试。";
    } else if (code === "AI_TIMEOUT") {
      result.hint =
        kind === "staff"
          ? "生成沟通卡超时了；请点击「重试」再试一次。"
          : kind === "followup"
            ? "追问偶尔需要更长时间；请点击「重试」再试一次，或把问题写得简短一些。"
            : "复杂图片分析时间会更长；请点击「重试」再试一次，或换一张主体更清晰的照片。";
    } else if (code === "AI_INVALID_RESPONSE") {
      result.hint = "再次尝试通常可以解决。";
    } else if (code === "IMAGE_UNCLEAR") {
      result.hint = "也可以选择“换一张”重新拍摄。";
    }
    return result;
  }

  return {
    code: "UNKNOWN",
    message: "出了点问题，请稍后重试。",
    retryable: true,
  };
}
