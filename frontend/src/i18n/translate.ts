import { EN_MESSAGES } from "./messages.en";

/** UI languages currently bundled. Keep this in sync with shared TARGET_LANGUAGES. */
export type UiLanguage = "zh-CN" | "en";

/** Maps a BCP-47 language code to the bundled UI language (Chinese fallback). */
export function resolveUiLanguage(language: string | null | undefined): UiLanguage {
  const code = (language ?? "").trim().toLowerCase();
  return code === "en" || code.startsWith("en-") ? "en" : "zh-CN";
}

export type MessageVars = Record<string, string | number>;

function interpolate(template: string, vars?: MessageVars): string {
  if (!vars) return template;
  return template.replace(/\{(\w+)\}/g, (match, key: string) => {
    const value = vars[key];
    return value === undefined ? match : String(value);
  });
}

/**
 * Translates a source (Simplified Chinese) message into the selected UI language.
 * The Chinese source string is also the dictionary key, so adding a language only needs
 * a new messages table. Missing English keys fall back to the Chinese source.
 */
export function translate(source: string, vars?: MessageVars, language: string = "zh-CN"): string {
  if (resolveUiLanguage(language) === "zh-CN") return interpolate(source, vars);
  return interpolate(EN_MESSAGES[source] ?? source, vars);
}
