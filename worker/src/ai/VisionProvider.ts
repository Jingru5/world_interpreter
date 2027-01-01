import type { AnalysisResult, FollowupResult, StaffMessageResult, UserContext } from "@look-understand/shared";

export interface AnalyzeInput {
  /** Image data URLs (data:image/jpeg;base64,...), in the order captured/selected. */
  images: string[];
  context: UserContext;
  language: string;
}

export interface FollowupInput {
  /** Image data URLs for the saved analysis, in the original order. */
  images: string[];
  previousResult: AnalysisResult;
  question: string;
  context: UserContext;
}

export interface StaffMessageInput {
  previousResult: AnalysisResult;
  /** Short message written by the user in the target language. */
  message: string;
  context: UserContext;
}

/**
 * Provider abstraction for visual interpretation.
 * Implementations must be independent of the frontend; Gemini is the initial implementation.
 */
export interface VisionProvider {
  analyze(input: AnalyzeInput): Promise<AnalysisResult>;
  followup(input: FollowupInput): Promise<FollowupResult>;
  staffMessage(input: StaffMessageInput): Promise<StaffMessageResult>;
}
