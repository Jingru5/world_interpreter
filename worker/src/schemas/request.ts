import { DEFAULT_LIMITS } from "@look-understand/shared";
import { z } from "zod";
import { analysisResultSchema } from "./analysis";
import { userContextSchema } from "./context";

/** Upper bound for base64 image strings; the byte limit is enforced separately against config. */
const imageDataUrlSchema = z.string().min(1).max(6_000_000);

export const analyzeRequestSchema = z.object({
  image: imageDataUrlSchema,
  context: userContextSchema,
});

export const followupRequestSchema = z.object({
  image: imageDataUrlSchema,
  previousResult: analysisResultSchema,
  question: z.string().trim().min(1).max(DEFAULT_LIMITS.maxQuestionLength),
  context: userContextSchema,
});

export type AnalyzeRequestInput = z.infer<typeof analyzeRequestSchema>;
export type FollowupRequestInput = z.infer<typeof followupRequestSchema>;
