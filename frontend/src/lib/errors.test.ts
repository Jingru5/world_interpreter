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
});
