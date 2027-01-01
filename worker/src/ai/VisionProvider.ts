import type { AnalysisResult, FollowupResult, UserContext } from "@look-understand/shared";

export interface AnalyzeInput {
  /** Image data URL (data:image/jpeg;base64,...). */
  image: string;
  context: UserContext;
  language: string;
}

export interface FollowupInput {
  /** Image data URL (data:image/jpeg;base64,...). */
  image: string;
  previousResult: AnalysisResult;
  question: string;
  context: UserContext;
}

/**
 * Provider abstraction for visual interpretation.
 * Implementations must be independent of the frontend; Gemini is the initial implementation.
 */
export interface VisionProvider {
  analyze(input: AnalyzeInput): Promise<AnalysisResult>;
  followup(input: FollowupInput): Promise<FollowupResult>;
}
