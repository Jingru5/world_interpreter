import type { AnalysisResult } from "@look-understand/shared";

export const SPEECH_LANG = "zh-CN";
export const MAX_SPEECH_CHARS = 8000;

export interface VoiceChoice {
  voice: SpeechSynthesisVoice | null;
  /** True when a Chinese voice was found. */
  hasChineseVoice: boolean;
}

function normalizeLang(lang: string): string {
  return lang.trim().toLowerCase().replace(/_/g, "-");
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

function cleanForSpeech(text: string): string {
  return text
    .replace(/[•·●▪◦]/g, "")
    .replace(/\r/g, "")
    .replace(/[ \t]*\n+[ \t]*/g, "，")
    .replace(/，{2,}/g, "，")
    .replace(/^[，。；、\s]+|[，；、\s]+$/g, "")
    .trim();
}

/** Builds the spoken script: title, summary, each section, then warnings. */
export function buildSpeechText(result: AnalysisResult): string {
  const parts: string[] = [];
  if (result.title) parts.push(cleanForSpeech(result.title));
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
