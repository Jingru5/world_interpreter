import { describe, expect, it } from "vitest";
import { ApiClientError, type ClientErrorCode } from "./api";
import { describeError } from "./errors";

describe("describeError", () => {
  it("formats a wait hint for rate limiting and quota errors", () => {
    const rate = describeError(new ApiClientError("RATE_LIMITED", "操作太频繁了，请稍等片刻再试。", { retryAfterSeconds: 30 }));
    expect(rate).toEqual({
      code: "RATE_LIMITED",
      message: "操作太频繁了，请稍等片刻再试。",
      hint: "请约 30 秒 后重试。",
      retryable: true,
    });

    const quota = describeError(
      new ApiClientError("QUOTA_EXCEEDED", "你的 Gemini 密钥请求过多或额度已用完，请稍后再试。", {
        status: 429,
        retryAfterSeconds: 3600,
      }),
    );
    expect(quota.hint).toBe("请约 1 小时 后重试。");
    expect(quota.retryable).toBe(true);
  });

  it("marks input and API key problems as non-retryable", () => {
    const codes: ClientErrorCode[] = [
      "INVALID_REQUEST",
      "INVALID_IMAGE",
      "IMAGE_TOO_LARGE",
      "PAYLOAD_TOO_LARGE",
      "IMAGE_UNCLEAR",
      "AI_BLOCKED",
      "API_KEY_REQUIRED",
      "API_KEY_INVALID",
    ];
    for (const code of codes) {
      const described = describeError(new ApiClientError(code, "服务端说明"));
      expect(described.retryable, code).toBe(false);
      expect(described.message).toBe("服务端说明");
    }
  });

  it("points missing or invalid keys to the AI key settings with Chinese fallbacks", () => {
    for (const code of ["API_KEY_REQUIRED", "API_KEY_INVALID"] as const) {
      const described = describeError(new ApiClientError(code, ""));
      expect(described.retryable).toBe(false);
      expect(described.message).toContain("Gemini");
      expect(described.hint).toContain("设置");
      expect(described.hint).toContain("AI 密钥");
    }
    expect(describeError(new ApiClientError("API_KEY_REQUIRED", "")).message).toContain("尚未设置");
    expect(describeError(new ApiClientError("API_KEY_INVALID", "")).message).toContain("无效");
    expect(describeError(new ApiClientError("QUOTA_EXCEEDED", "")).message).toContain("密钥");
  });

  it("marks transient AI failures as retryable with helpful hints", () => {
    const unavailable = describeError(new ApiClientError("AI_UNAVAILABLE", "AI 服务暂时不可用，请稍后重试。"));
    expect(unavailable.retryable).toBe(true);
    expect(unavailable.hint).toBeUndefined();

    const timeout = describeError(new ApiClientError("AI_TIMEOUT", "AI 响应超时了，请稍后重试。"));
    expect(timeout.retryable).toBe(true);
    expect(timeout.hint).toContain("重试");
    expect(timeout.hint).toContain("复杂图片");

    const followupTimeout = describeError(
      new ApiClientError("AI_TIMEOUT", "AI 响应超时了，请稍后重试。", { status: 504 }),
      "followup",
    );
    expect(followupTimeout.retryable).toBe(true);
    expect(followupTimeout.hint).toContain("追问");
    expect(followupTimeout.hint).not.toContain("复杂图片");

    const staffTimeout = describeError(
      new ApiClientError("AI_TIMEOUT", "AI 响应超时了，请稍后重试。", { status: 504 }),
      "staff",
    );
    expect(staffTimeout.retryable).toBe(true);
    expect(staffTimeout.hint).toContain("生成沟通卡");
    expect(staffTimeout.hint).not.toContain("复杂图片");

    const invalid = describeError(new ApiClientError("AI_INVALID_RESPONSE", "AI 返回的结果不完整，请重试。"));
    expect(invalid.retryable).toBe(true);
    expect(invalid.hint).toBeTruthy();

    const unclear = describeError(new ApiClientError("IMAGE_UNCLEAR", "这张图片不够清晰。"));
    expect(unclear.retryable).toBe(false);
    expect(unclear.hint).toContain("换一张");
  });

  it("maps client-side network, timeout, abort and bad-response errors", () => {
    expect(describeError(new ApiClientError("NETWORK_ERROR", "网络连接失败，请检查网络后重试。"))).toMatchObject({
      code: "NETWORK_ERROR",
      retryable: true,
    });
    expect(describeError(new ApiClientError("TIMEOUT", "请求超时了，请检查网络后重试。"))).toMatchObject({
      code: "TIMEOUT",
      retryable: true,
    });
    expect(describeError(new ApiClientError("TIMEOUT", "请求超时了，请检查网络后重试。")).hint).toBeTruthy();
    expect(describeError(new ApiClientError("TIMEOUT", "请求超时了，请检查网络后重试。"), "followup").hint).toContain(
      "追问",
    );
    expect(describeError(new ApiClientError("TIMEOUT", "请求超时了，请检查网络后重试。"), "staff").hint).toContain(
      "生成沟通卡",
    );
    expect(describeError(new ApiClientError("ABORTED", "请求已取消。"))).toMatchObject({ code: "ABORTED", retryable: true });
    expect(describeError(new ApiClientError("BAD_RESPONSE", "服务返回了无法识别的内容，请稍后重试。"))).toMatchObject({
      code: "BAD_RESPONSE",
      retryable: true,
    });
  });

  it("falls back to a Chinese message for unknown error codes and non-API errors", () => {
    const unknownCode = describeError(new ApiClientError("SOMETHING_NEW" as ClientErrorCode, ""));
    expect(unknownCode.message).toBe("出了点问题，请稍后重试。");
    expect(unknownCode.retryable).toBe(true);

    const generic = describeError(new Error("boom"));
    expect(generic).toEqual({ code: "UNKNOWN", message: "出了点问题，请稍后重试。", retryable: true });

    const string = describeError("boom");
    expect(string.code).toBe("UNKNOWN");
  });

  it("localizes messages and hints to English for API errors", () => {
    const rate = describeError(
      new ApiClientError("RATE_LIMITED", "操作太频繁了，请稍等片刻再试。", { retryAfterSeconds: 45 }),
      "analyze",
      "en",
    );
    expect(rate.message).toBe("Too many requests. Please wait a moment and try again.");
    expect(rate.hint).toBe("Try again in about 45 s.");

    const quota = describeError(
      new ApiClientError("QUOTA_EXCEEDED", "你的 Gemini 密钥请求过多或额度已用完，请稍后再试。", {
        retryAfterSeconds: 3600,
      }),
      "analyze",
      "en",
    );
    expect(quota.hint).toBe("Try again in about 1 h.");

    const keyRequired = describeError(new ApiClientError("API_KEY_REQUIRED", ""), "analyze", "en");
    expect(keyRequired.message).toBe("No Gemini API key is set. Add one in Settings → AI Key.");
    expect(keyRequired.hint).toBe("Go to Settings → AI Key to check your key, then try again.");

    const invalid = describeError(new ApiClientError("API_KEY_INVALID", ""), "analyze", "en");
    expect(invalid.message).toBe("The API key is invalid or cannot use Gemini. Please check the key and try again.");

    const unclear = describeError(new ApiClientError("IMAGE_UNCLEAR", "这张图片不够清晰。"), "analyze", "en");
    expect(unclear.message).toBe(
      "This image is not clear enough to identify reliably. Hold steady, move closer, and try again in good light.",
    );
    expect(unclear.hint).toBe("You can also tap “Try another photo” to retake it.");

    const network = describeError(new ApiClientError("NETWORK_ERROR", "网络连接失败，请检查网络后重试。"), "analyze", "en");
    expect(network.message).toBe("Network connection failed. Check your connection and try again.");
    expect(network.retryable).toBe(true);

    expect(describeError(new Error("boom"), "analyze", "en")).toEqual({
      code: "UNKNOWN",
      message: "Something went wrong. Please try again later.",
      retryable: true,
    });
  });

  it("localizes timeout and busy hints in English", () => {
    const timeout = (kind: "analyze" | "followup" | "staff") =>
      describeError(new ApiClientError("AI_TIMEOUT", "AI 响应超时了，请稍后重试。"), kind, "en");
    expect(timeout("analyze").hint).toBe(
      "Complex images take longer. Tap Retry again, or try a clearer, closer photo.",
    );
    expect(timeout("followup").hint).toBe(
      "Follow-ups sometimes take longer. Tap Retry again, or ask a shorter question.",
    );
    expect(timeout("staff").hint).toBe("Generating the staff card timed out. Tap Retry to try again.");

    const timeoutNetwork = describeError(new ApiClientError("TIMEOUT", "请求超时了，请检查网络后重试。"), "followup", "en");
    expect(timeoutNetwork.message).toBe("The request timed out. Check your network and try again.");
    expect(timeoutNetwork.hint).toBe(
      "Follow-ups can take a little while. Check your network and try again.",
    );

    const busy = describeError(
      new ApiClientError("AI_UNAVAILABLE", "AI 服务当前繁忙，请稍后重试。"),
      "analyze",
      "en",
    );
    expect(busy.message).toBe("AI service is busy right now. Please try again shortly.");
  });

  it("maps Chinese quota server messages to the right English quota notice", () => {
    const daily = describeError(
      new ApiClientError(
        "QUOTA_EXCEEDED",
        "你的 Gemini 密钥今日额度已用完，请等待配额重置，或在 Google AI Studio 检查套餐与账单设置。",
      ),
      "analyze",
      "en",
    );
    expect(daily.message).toBe(
      "Today's quota is used up. Wait for it to reset, or check your plan and billing in Google AI Studio.",
    );

    const perMinute = describeError(new ApiClientError("QUOTA_EXCEEDED", "Gemini 密钥每分钟请求次数已达上限"), "analyze", "en");
    expect(perMinute.message).toBe("Your Gemini key has hit its request rate limit. Please try again later.");

    const generic = describeError(new ApiClientError("QUOTA_EXCEEDED", "请求过多"), "analyze", "en");
    expect(generic.message).toBe("Your Gemini key has exceeded its quota. Please try again later.");
  });
});
