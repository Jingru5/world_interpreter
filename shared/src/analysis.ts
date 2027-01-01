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
  sections: AnalysisSection[];
  warnings?: string[];
  followUpSuggestions?: string[];
  language: string;
}

/** Structured answer returned by POST /api/followup. */
export interface FollowupResult {
  answer: string;
  followUpSuggestions?: string[];
  warnings?: string[];
  language: string;
}
