/**
 * The user's own Gemini API key travels in this request header.
 * Keys must never be placed in request bodies, URLs, prompts or logs.
 */
export const API_KEY_HEADER = "x-gemini-api-key";

export const API_KEY_MIN_LENGTH = 20;
export const API_KEY_MAX_LENGTH = 200;

const API_KEY_PATTERN = /^[A-Za-z0-9_-]+$/;

/** Trims whitespace commonly introduced when pasting a key from the clipboard. */
export function normalizeApiKey(value: string): string {
  return value.trim();
}

/**
 * Basic format check shared by the app and the Worker before contacting Gemini.
 * Google AI Studio keys are URL-safe tokens; rejecting whitespace / unexpected characters early
 * keeps malformed values out of HTTP headers and avoids pointless upstream calls.
 */
export function isValidApiKeyFormat(value: string): boolean {
  return (
    value.length >= API_KEY_MIN_LENGTH &&
    value.length <= API_KEY_MAX_LENGTH &&
    API_KEY_PATTERN.test(value)
  );
}
