import type { LanguageOption, PublicConfig } from "./api";

export const APP_NAME = "Look & Understand";
export const APP_VERSION = "1.0.0";

export const TARGET_LANGUAGES: LanguageOption[] = [
  { code: "zh-CN", label: "简体中文" },
  { code: "en", label: "English" },
];

export const DEFAULT_TARGET_LANGUAGE = "zh-CN";

export const AI_DISCLOSURE =
  "图片会发送给第三方 AI 服务（Google Gemini）进行分析，不会保存在我们的服务器上。请勿拍摄或上传身份证件、银行卡、病历等敏感信息。";

export const DEFAULT_LIMITS = {
  /** Maximum decoded image size accepted by the backend (per image). */
  maxImageBytes: 3_000_000,
  /** Maximum number of images accepted in one analysis/follow-up request. */
  maxImages: 4,
  /** Maximum gallery file size accepted before compression. */
  maxUploadBytes: 20 * 1024 * 1024,
  /** Per-client per-minute cap (abuse protection for the Worker; AI quota belongs to each user's key). */
  clientRateLimitPerMinute: 8,
  maxQuestionLength: 300,
} as const;

export const IMAGE_POLICY = {
  defaultMaxDimension: 1280,
  highDetailMaxDimension: 2048,
  jpegQuality: 0.82,
  highDetailJpegQuality: 0.9,
  cameraJpegQuality: 0.92,
} as const;

/** Number of local history entries kept in IndexedDB. */
export const MAX_HISTORY_ENTRIES = 30;

/** Default local model used when the worker is unreachable, plus server overrides. */
export const DEFAULT_PUBLIC_CONFIG: PublicConfig = {
  appName: APP_NAME,
  version: APP_VERSION,
  targetLanguages: TARGET_LANGUAGES,
  defaultTargetLanguage: DEFAULT_TARGET_LANGUAGE,
  maxImageBytes: DEFAULT_LIMITS.maxImageBytes,
  maxImages: DEFAULT_LIMITS.maxImages,
  maxQuestionLength: DEFAULT_LIMITS.maxQuestionLength,
  image: { ...IMAGE_POLICY, maxUploadBytes: DEFAULT_LIMITS.maxUploadBytes },
  aiDisclosure: AI_DISCLOSURE,
};
