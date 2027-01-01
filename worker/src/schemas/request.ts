import { DEFAULT_LIMITS } from "@look-understand/shared";
import { z } from "zod";
import { analysisResultSchema } from "./analysis";
import { userContextSchema } from "./context";

/** Upper bound for base64 image strings; the byte limit is enforced separately against config. */
const imageDataUrlSchema = z.string().min(1).max(6_000_000);
const imageListSchema = z.array(imageDataUrlSchema).min(1).max(DEFAULT_LIMITS.maxImages);

function requireImage(
  value: { images?: string[]; image?: string },
  ctx: z.RefinementCtx,
): void {
  if (!value.images && !value.image) {
    ctx.addIssue({
      code: "custom",
      path: ["images"],
      message: "At least one image is required",
    });
  }
}

/** Accepts the current `images` array and the legacy single `image` field from older clients. */
export const analyzeRequestSchema = z
  .object({
    images: imageListSchema.optional(),
    image: imageDataUrlSchema.optional(),
    context: userContextSchema,
  })
  .superRefine(requireImage)
  .transform((value) => ({
    images: value.images ?? (value.image ? [value.image] : []),
    context: value.context,
  }));

export const followupRequestSchema = z
  .object({
    images: imageListSchema.optional(),
    image: imageDataUrlSchema.optional(),
    previousResult: analysisResultSchema,
    question: z.string().trim().min(1).max(DEFAULT_LIMITS.maxQuestionLength),
    context: userContextSchema,
  })
  .superRefine(requireImage)
  .transform((value) => ({
    images: value.images ?? (value.image ? [value.image] : []),
    previousResult: value.previousResult,
    question: value.question,
    context: value.context,
  }));

export const staffMessageRequestSchema = z.object({
  previousResult: analysisResultSchema,
  message: z.string().trim().min(1).max(DEFAULT_LIMITS.maxQuestionLength),
  context: userContextSchema,
});

export type AnalyzeRequestInput = z.infer<typeof analyzeRequestSchema>;
export type FollowupRequestInput = z.infer<typeof followupRequestSchema>;
export type StaffMessageRequestInput = z.infer<typeof staffMessageRequestSchema>;
