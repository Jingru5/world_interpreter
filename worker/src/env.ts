/**
 * Worker bindings and environment variables.
 * No server-side AI secret is stored: every AI request carries the user's own Gemini key
 * in the `x-gemini-api-key` header for that single request only.
 */
export interface Env {
  /** Vision-capable Gemini model id. Defaults to a free-tier Flash model. */
  GEMINI_MODEL?: string;
  /**
   * Comma-separated fallback models tried once each, in order, when the primary model is
   * overloaded/unavailable/rate-limited; "" or "off" disables.
   */
  GEMINI_FALLBACK_MODELS?: string;
  /** Legacy single-model alias used when GEMINI_FALLBACK_MODELS is not set. */
  GEMINI_FALLBACK_MODEL?: string;
  /** "low" | "medium" | "high" — empty/"off" omits thinkingConfig. */
  GEMINI_THINKING_LEVEL?: string;
  /** Override for proxies or tests. */
  GEMINI_API_BASE_URL?: string;
  /** Per-client per-minute abuse protection (each user's AI quota belongs to their own key). */
  CLIENT_RATE_LIMIT_PER_MINUTE?: string;
  MAX_IMAGE_BYTES?: string;
  REQUEST_TIMEOUT_MS?: string;
  ALLOWED_ORIGINS?: string;
}
