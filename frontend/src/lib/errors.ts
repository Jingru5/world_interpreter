import { resolveUiLanguage, translate } from "../i18n/translate";
import { ApiClientError } from "./api";
import { formatWait } from "./format";

export interface UserFacingError {
  code: string;
  /** Primary message shown to the user. */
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
  NETWORK_ERROR: "网络连接失败，请检查网络后重试。",
  TIMEOUT: "请求超时了，请检查网络后重试。",
  ABORTED: "请求已取消。",
  BAD_RESPONSE: "服务返回了无法识别的内容，请稍后重试。",
};

const QUOTA_DAILY_MESSAGE =
  "今日额度已用完，请等待配额重置，或在 Google AI Studio 检查套餐与账单设置。";
const QUOTA_RATE_MESSAGE = "Gemini 密钥的请求频率已达上限，请稍后再试。";
const QUOTA_DEFAULT_MESSAGE = "你的 Gemini 密钥请求过多或额度已用完，请稍后再试。";

function localizedMessage(code: string, error: ApiClientError, language: string): string {
  if (resolveUiLanguage(language) === "zh-CN") {
    const fallback = FALLBACK_MESSAGES[code];
    if (code === "NETWORK_ERROR" || code === "TIMEOUT" || code === "ABORTED" || code === "BAD_RESPONSE") {
      return fallback ?? "出了点问题，请稍后重试。";
    }
    return error.message || fallback || "出了点问题，请稍后重试。";
  }
  if (code === "QUOTA_EXCEEDED") {
    const serverMessage = error.message;
    if (/今日额度|每日额度|今日配额|每日配额/.test(serverMessage)) {
      return translate(QUOTA_DAILY_MESSAGE, undefined, language);
    }
    if (/频率|每分钟|速率|频繁/.test(serverMessage)) {
      return translate(QUOTA_RATE_MESSAGE, undefined, language);
    }
    return translate(QUOTA_DEFAULT_MESSAGE, undefined, language);
  }
  if (code === "AI_UNAVAILABLE" && error.message.includes("繁忙")) {
    return translate("AI 服务当前繁忙，请稍后重试。", undefined, language);
  }
  const fallback = FALLBACK_MESSAGES[code];
  return translate(fallback ?? "出了点问题，请稍后重试。", undefined, language);
}

/**
 * Converts any thrown value into a user-facing message with a retry hint in the selected UI language.
 * Server-provided messages are Chinese; English locales map stable error codes locally.
 */
export function describeError(
  error: unknown,
  kind: "analyze" | "followup" | "staff" = "analyze",
  language: string = "zh-CN",
): UserFacingError {
  const isEnglish = resolveUiLanguage(language) === "en";
  if (error instanceof ApiClientError) {
    const code: string = error.code;
    if (code === "NETWORK_ERROR") {
      return { code, message: localizedMessage(code, error, language), retryable: true };
    }
    if (code === "TIMEOUT") {
      const hintKey =
        kind === "staff"
          ? "生成沟通卡可能需要一点时间，请确认网络稳定后重试。"
          : kind === "followup"
            ? "追问可能需要一点时间，请确认网络稳定后重试。"
            : "图片分析可能需要一点时间，请确认网络稳定后重试。";
      return {
        code,
        message: localizedMessage(code, error, language),
        hint: translate(hintKey, undefined, isEnglish ? "en" : "zh-CN"),
        retryable: true,
      };
    }
    if (code === "ABORTED" || code === "BAD_RESPONSE") {
      return { code, message: localizedMessage(code, error, language), retryable: true };
    }

    const message = localizedMessage(code, error, language);
    const retryable = !NON_RETRYABLE_CODES.has(code);
    const result: UserFacingError = { code, message, retryable };
    if ((code === "RATE_LIMITED" || code === "QUOTA_EXCEEDED") && error.retryAfterSeconds) {
      const wait = formatWait(error.retryAfterSeconds, language);
      result.hint = translate("请约 {wait} 后重试。", { wait }, language);
    } else if (code === "API_KEY_REQUIRED" || code === "API_KEY_INVALID") {
      result.hint = translate("请前往「设置 → AI 密钥」检查密钥后重试。", undefined, language);
    } else if (code === "AI_TIMEOUT") {
      const hintKey =
        kind === "staff"
          ? "生成沟通卡超时了；请点击「重试」再试一次。"
          : kind === "followup"
            ? "追问偶尔需要更长时间；请点击「重试」再试一次，或把问题写得简短一些。"
            : "复杂图片分析时间会更长；请点击「重试」再试一次，或换一张主体更清晰的照片。";
      result.hint = translate(hintKey, undefined, language);
    } else if (code === "AI_INVALID_RESPONSE") {
      result.hint = translate("再次尝试通常可以解决。", undefined, language);
    } else if (code === "IMAGE_UNCLEAR") {
      result.hint = translate("也可以选择“换一张”重新拍摄。", undefined, language);
    }
    return result;
  }

  return {
    code: "UNKNOWN",
    message: translate("出了点问题，请稍后重试。", undefined, language),
    retryable: true,
  };
}
