export type VisionErrorCode =
  | "API_KEY_INVALID"
  | "QUOTA_EXCEEDED"
  | "AI_UNAVAILABLE"
  | "AI_TIMEOUT"
  | "AI_BLOCKED"
  | "AI_INVALID_RESPONSE"
  | "IMAGE_UNCLEAR";

export interface VisionProviderErrorOptions {
  upstreamStatus?: number;
  /** Internal diagnostic detail (never sent to the client). */
  upstreamDetail?: string;
  retryAfterSeconds?: number;
  cause?: unknown;
}

/** Error raised by a VisionProvider. `message` is a user-safe Chinese message. */
export class VisionProviderError extends Error {
  readonly code: VisionErrorCode;
  readonly upstreamStatus?: number;
  readonly upstreamDetail?: string;
  readonly retryAfterSeconds?: number;

  constructor(code: VisionErrorCode, message: string, options: VisionProviderErrorOptions = {}) {
    super(message, options.cause !== undefined ? { cause: options.cause } : undefined);
    this.name = "VisionProviderError";
    this.code = code;
    this.upstreamStatus = options.upstreamStatus;
    this.upstreamDetail = options.upstreamDetail;
    this.retryAfterSeconds = options.retryAfterSeconds;
  }
}
