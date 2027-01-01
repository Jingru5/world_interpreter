/**
 * The user's own Gemini API key travels in this request header.
 * Keys must never be placed in request bodies, URLs, prompts or logs.
 */
export const API_KEY_HEADER = "x-gemini-api-key";

export const API_KEY_MIN_LENGTH = 20;
export const API_KEY_MAX_LENGTH = 200;

/**
 * Dots are required for Google AI Studio's newer `AQ.`-prefixed keys alongside the legacy
 * `AIza...` format. Everything else outside this set (whitespace, `*` from masked displays, etc.)
 * is still rejected before a key can reach an HTTP header.
 */
const API_KEY_PATTERN = /^[A-Za-z0-9_.-]+$/;

/** Trims whitespace commonly introduced when pasting a key from the clipboard. */
export function normalizeApiKey(value: string): string {
  return value.trim();
}

/**
 * Basic format check shared by the app and the Worker before contacting Gemini.
 * Accepts both legacy `AIza...` keys and newer `AQ.`-prefixed keys (typically ~53 characters,
 * sometimes longer); rejecting whitespace / unexpected characters early keeps malformed values
 * out of HTTP headers and avoids pointless upstream calls.
 */
export function isValidApiKeyFormat(value: string): boolean {
  return (
    value.length >= API_KEY_MIN_LENGTH &&
    value.length <= API_KEY_MAX_LENGTH &&
    API_KEY_PATTERN.test(value)
  );
}
