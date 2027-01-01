/** Scene categories the AI can choose from. Never selected manually by the user. */
export const SCENE_TYPES = [
  "restaurant",
  "grocery",
  "medicine",
  "museum",
  "manual",
  "sign",
  "nature",
  "general",
] as const;

export type SceneType = (typeof SCENE_TYPES)[number];

export const EVIDENCE_LEVELS = ["high", "medium", "low"] as const;

export type EvidenceLevel = (typeof EVIDENCE_LEVELS)[number];

export interface AnalysisSection {
  heading: string;
  content: string;
}

/** One local-language phrase for showing to shop, restaurant, or medical staff. */
export interface StaffPhrase {
  /** Short Chinese label telling the user what this sentence asks. */
  label: string;
  /** Natural local-language sentence to show and read aloud. */
  text: string;
  /** Full Chinese translation of `text` so the user knows exactly what they are showing. */
  translation?: string;
}

/**
 * Local-language communication card generated with an analysis so the user can show or
 * read a phrase to staff without typing. All `text` / `greeting` fields are in the local
 * language; `languageName`, `label`, and the translation fields are in the target (Chinese)
 * language.
 */
export interface StaffCard {
  /** BCP-47 language tag for speech synthesis (e.g. en-US, ja-JP). */
  languageCode: string;
  /** Local language name in Chinese (e.g. 英语、日语). */
  languageName: string;
  /** Short polite opening in the local language. */
  greeting: string;
  /** Full Chinese translation of `greeting`. */
  greetingTranslation?: string;
  /** 2–4 scene-specific phrases in the local language. */
  phrases: StaffPhrase[];
}

/**
 * Structured analysis returned by POST /api/analyze.
 * `sceneConfidence` is a model estimate, not a calibrated probability.
 */
export interface AnalysisResult {
  scene: SceneType;
  sceneConfidence: number;
  evidenceLevel: EvidenceLevel;
  detectedObjects: string[];
  title: string;
  subtitle?: string;
  originalText?: string;
  translation?: string;
  summary: string;
  /** One-sentence plain-language conclusion shown first in large type. */
  bottomLine?: string;
  /** 2–4 short actionable takeaways shown first in large type. */
  keyPoints?: string[];
  sections: AnalysisSection[];
  warnings?: string[];
  followUpSuggestions?: string[];
  /** Local-language phrases for showing to staff (absent on older saved results). */
  staffCard?: StaffCard;
  language: string;
}

/** Structured answer returned by POST /api/followup. */
export interface FollowupResult {
  answer: string;
  followUpSuggestions?: string[];
  warnings?: string[];
  language: string;
}

/** Translation of a short user message into the local language for showing to staff. */
export interface StaffMessageResult {
  languageCode: string;
  languageName: string;
  localText: string;
}
