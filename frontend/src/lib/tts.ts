import type { AnalysisResult } from "@look-understand/shared";

export const SPEECH_LANG = "zh-CN";
export const MAX_SPEECH_CHARS = 8000;

export interface VoiceChoice {
  voice: SpeechSynthesisVoice | null;
  /** True when a Chinese voice was found. */
  hasChineseVoice: boolean;
}

export interface LanguageVoiceChoice {
  voice: SpeechSynthesisVoice | null;
  hasVoice: boolean;
}

function normalizeLang(lang: string): string {
  return lang.trim().toLowerCase().replace(/_/g, "-");
}

function isChineseLanguage(lang: string): boolean {
  const normalized = normalizeLang(lang);
  return normalized === "zh" || normalized.startsWith("zh-") || normalized === "cmn" || normalized.startsWith("cmn-");
}

function scoreVoice(voice: SpeechSynthesisVoice): number {
  const lang = normalizeLang(voice.lang || "");
  if (lang === "zh-cn" || lang === "zh-hans-cn" || lang === "cmn-cn" || lang === "cmn-hans-cn") return 100;
  if (lang.startsWith("zh-hans") || lang.startsWith("cmn-hans")) return 95;
  if (lang === "zh-sg" || lang.startsWith("zh-sg-")) return 90;
  if (lang === "zh" || lang.startsWith("zh-")) return 80;
  if (lang.startsWith("cmn")) return 75;
  return 0;
}

/**
 * Picks the best Chinese voice: zh-CN > zh-Hans > zh-SG > any zh-*.
 * Returns voice=null when no Chinese voice exists (speech may still fall back to the system default).
 */
export function pickChineseVoice(voices: readonly SpeechSynthesisVoice[] | null | undefined): VoiceChoice {
  let best: SpeechSynthesisVoice | null = null;
  let bestScore = 0;
  for (const voice of voices ?? []) {
    const score = scoreVoice(voice);
    if (score > bestScore) {
      best = voice;
      bestScore = score;
    }
  }
  return { voice: best, hasChineseVoice: best !== null };
}

/**
 * Picks the best voice matching any BCP-47 language tag (used by the local-language staff card).
 * Chinese tags reuse the zh-CN-first preference; other languages prefer an exact region match,
 * then a same-language voice.
 */
export function pickVoiceForLanguage(
  voices: readonly SpeechSynthesisVoice[] | null | undefined,
  lang: string,
): LanguageVoiceChoice {
  if (isChineseLanguage(lang)) {
    const choice = pickChineseVoice(voices);
    return { voice: choice.voice, hasVoice: choice.hasChineseVoice };
  }
  const target = normalizeLang(lang);
  const primary = target.split("-")[0] ?? "";
  let best: SpeechSynthesisVoice | null = null;
  let bestScore = 0;
  for (const voice of voices ?? []) {
    const voiceLang = normalizeLang(voice.lang || "");
    let score = 0;
    if (voiceLang === target) score = 100;
    else if (voiceLang.startsWith(`${target}-`)) score = 90;
    else if (voiceLang === primary) score = 80;
    else if (primary && voiceLang.startsWith(`${primary}-`)) score = 70;
    if (score > bestScore) {
      best = voice;
      bestScore = score;
    }
  }
  return { voice: best, hasVoice: best !== null };
}

function cleanForSpeech(text: string): string {
  return text
    .replace(/[•·●▪◦]/g, "")
    .replace(/\r/g, "")
    .replace(/[ \t]*\n+[ \t]*/g, "，")
    .replace(/，{2,}/g, "，")
    .replace(/^[，。；、\s]+|[，；、\s]+$/g, "")
    .trim();
}

/** Builds the spoken script: title, conclusion, key points, summary, sections, then warnings. */
export function buildSpeechText(result: AnalysisResult): string {
  const parts: string[] = [];
  if (result.title) parts.push(cleanForSpeech(result.title));
  if (result.bottomLine) parts.push(cleanForSpeech(result.bottomLine));
  if (result.keyPoints && result.keyPoints.length > 0) {
    parts.push(`要点：${result.keyPoints.map(cleanForSpeech).filter(Boolean).join("。")}`);
  }
  parts.push(cleanForSpeech(result.summary));
  for (const section of result.sections) {
    const heading = cleanForSpeech(section.heading);
    const content = cleanForSpeech(section.content);
    if (heading || content) parts.push([heading, content].filter(Boolean).join("。"));
  }
  if (result.warnings && result.warnings.length > 0) {
    parts.push(`注意事项：${result.warnings.map(cleanForSpeech).join("。")}`);
  }
  const script = parts
    .filter((part) => part.length > 0)
    .join("。\n")
    .replace(/。{2,}/g, "。")
    .replace(/。\n/g, "\n")
    .trim();
  return script.length > MAX_SPEECH_CHARS ? script.slice(0, MAX_SPEECH_CHARS) : script;
}
