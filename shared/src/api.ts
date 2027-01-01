import type { AnalysisResult, FollowupResult } from "./analysis";
import type { UserContext } from "./context";

export const API_ERROR_CODES = [
  "INVALID_REQUEST",
  "INVALID_IMAGE",
  "IMAGE_TOO_LARGE",
  "PAYLOAD_TOO_LARGE",
  "IMAGE_UNCLEAR",
  "RATE_LIMITED",
  "QUOTA_EXCEEDED",
  "API_KEY_REQUIRED",
  "API_KEY_INVALID",
  "AI_UNAVAILABLE",
  "AI_TIMEOUT",
  "AI_BLOCKED",
  "AI_INVALID_RESPONSE",
  "NOT_FOUND",
  "INTERNAL",
] as const;

export type ApiErrorCode = (typeof API_ERROR_CODES)[number];

export interface ApiError {
  code: ApiErrorCode;
  /** User-facing message in Simplified Chinese. */
  message: string;
  retryAfterSeconds?: number;
}

export interface ApiMeta {
  requestId?: string;
}

export interface ApiSuccess<T> {
  ok: true;
  data: T;
  meta?: ApiMeta;
}

export interface ApiFailure {
  ok: false;
  error: ApiError;
}

export type ApiResponse<T> = ApiSuccess<T> | ApiFailure;

export interface AnalyzeRequest {
  /** Image as a data URL: data:image/jpeg;base64,... */
  image: string;
  context: UserContext;
}

export interface FollowupRequest {
  image: string;
  previousResult: AnalysisResult;
  question: string;
  context: UserContext;
}

export interface HealthStatus {
  status: "ok";
  time: string;
}

/** Result of GET /api/verify-key when the supplied personal key can reach Gemini. */
export interface VerifyKeyResult {
  valid: boolean;
}

export interface LanguageOption {
  code: string;
  label: string;
}

export interface ImagePolicy {
  defaultMaxDimension: number;
  highDetailMaxDimension: number;
  jpegQuality: number;
  highDetailJpegQuality: number;
  cameraJpegQuality: number;
  maxUploadBytes: number;
}

/** Public, non-sensitive application configuration returned by GET /api/config. */
export interface PublicConfig {
  appName: string;
  version: string;
  targetLanguages: LanguageOption[];
  defaultTargetLanguage: string;
  maxImageBytes: number;
  maxQuestionLength: number;
  image: ImagePolicy;
  aiDisclosure: string;
}

export type AnalyzeResponse = ApiResponse<AnalysisResult>;
export type FollowupResponse = ApiResponse<FollowupResult>;
