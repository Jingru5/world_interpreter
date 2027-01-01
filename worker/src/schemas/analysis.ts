import {
  EVIDENCE_LEVELS,
  SCENE_TYPES,
  type AnalysisResult,
  type FollowupResult,
} from "@look-understand/shared";
import { z } from "zod";

const optionalText = (max: number) =>
  z
    .string()
    .trim()
    .max(max)
    .nullable()
    .optional()
    .transform((value) => (value ? value : undefined));

const optionalSuggestions = z
  .array(z.string().trim().max(120))
  .max(6)
  .nullable()
  .optional()
  .transform((values) => {
    const cleaned = (values ?? [])
      .map((value) => value.trim())
      .filter((value) => value.length > 0)
      .slice(0, 4);
    return cleaned.length > 0 ? cleaned : undefined;
  });

const optionalWarnings = z
  .array(z.string().trim().max(400))
  .max(8)
  .nullable()
  .optional()
  .transform((values) => {
    const cleaned = (values ?? [])
      .map((value) => value.trim())
      .filter((value) => value.length > 0)
      .slice(0, 5);
    return cleaned.length > 0 ? cleaned : undefined;
  });

const aiSectionSchema = z.object({
  heading: z.string().trim().min(1).max(60),
  content: z.string().trim().min(1).max(2000),
});

/**
 * Schema for the JSON produced by the vision model for /api/analyze.
 * Tolerates nulls and minor variations (e.g. confidence given as 0-100) before mapping
 * to the stricter public AnalysisResult.
 */
export const aiAnalysisSchema = z.object({
  scene: z.enum(SCENE_TYPES),
  sceneConfidence: z
    .number()
    .min(0)
    .max(100)
    .transform((value) => (value > 1 ? value / 100 : value)),
  evidenceLevel: z.enum(EVIDENCE_LEVELS),
  detectedObjects: z
    .array(z.string().trim().min(1).max(80))
    .max(12)
    .default([])
    .transform((items) => items.slice(0, 8)),
  title: z.string().trim().min(1).max(150),
  subtitle: optionalText(160),
  originalText: optionalText(4000),
  translation: optionalText(4000),
  summary: z.string().trim().min(1).max(1200),
  sections: z
    .array(aiSectionSchema)
    .max(12)
    .default([])
    .transform((items) => items.slice(0, 8)),
  warnings: optionalWarnings,
  followUpSuggestions: optionalSuggestions,
  language: z.string().trim().min(2).max(24).optional().default("zh-CN"),
  unableToIdentify: z.boolean().optional().default(false),
});

export type AiAnalysisOutput = z.infer<typeof aiAnalysisSchema>;

/** Strict schema used to validate the previousResult sent back by the client for follow-ups. */
export const analysisResultSchema = z.object({
  scene: z.enum(SCENE_TYPES),
  sceneConfidence: z.number().min(0).max(1),
  evidenceLevel: z.enum(EVIDENCE_LEVELS),
  detectedObjects: z.array(z.string().trim().min(1).max(80)).max(10),
  title: z.string().trim().min(1).max(150),
  subtitle: z.string().trim().max(200).optional(),
  originalText: z.string().trim().max(5000).optional(),
  translation: z.string().trim().max(5000).optional(),
  summary: z.string().trim().min(1).max(1500),
  sections: z
    .array(
      z.object({
        heading: z.string().trim().min(1).max(80),
        content: z.string().trim().min(1).max(3000),
      }),
    )
    .max(12),
  warnings: z.array(z.string().trim().min(1).max(500)).max(8).optional(),
  followUpSuggestions: z.array(z.string().trim().min(1).max(120)).max(6).optional(),
  language: z.string().trim().min(2).max(24),
});

const aiFollowupSchema = z.object({
  answer: z.string().trim().min(1).max(3000),
  followUpSuggestions: optionalSuggestions,
  warnings: optionalWarnings,
  language: z.string().trim().min(2).max(24).optional().default("zh-CN"),
});

export type AiFollowupOutput = z.infer<typeof aiFollowupSchema>;

/** Parse and validate AI follow-up output. */
export const aiFollowupResultSchema = aiFollowupSchema;

function clampConfidence(value: number): number {
  const bounded = Math.min(1, Math.max(0, value));
  return Math.round(bounded * 100) / 100;
}

/**
 * Map validated AI output to the public AnalysisResult.
 * `language` is always the requested target language, never trusted from the model.
 */
export function toAnalysisResult(parsed: AiAnalysisOutput, language: string): AnalysisResult {
  const result: AnalysisResult = {
    scene: parsed.scene,
    sceneConfidence: clampConfidence(parsed.sceneConfidence),
    evidenceLevel: parsed.evidenceLevel,
    detectedObjects: parsed.detectedObjects,
    title: parsed.title,
    summary: parsed.summary,
    sections: parsed.sections,
    language,
  };
  if (parsed.subtitle) result.subtitle = parsed.subtitle;
  if (parsed.originalText) result.originalText = parsed.originalText;
  if (parsed.translation) result.translation = parsed.translation;
  if (parsed.warnings && parsed.warnings.length > 0) result.warnings = parsed.warnings;
  if (parsed.followUpSuggestions && parsed.followUpSuggestions.length > 0) {
    result.followUpSuggestions = parsed.followUpSuggestions;
  }
  return result;
}

/** Map validated AI follow-up output to the public FollowupResult. */
export function toFollowupResult(parsed: AiFollowupOutput, language: string): FollowupResult {
  const result: FollowupResult = {
    answer: parsed.answer,
    language,
  };
  if (parsed.followUpSuggestions && parsed.followUpSuggestions.length > 0) {
    result.followUpSuggestions = parsed.followUpSuggestions;
  }
  if (parsed.warnings && parsed.warnings.length > 0) {
    result.warnings = parsed.warnings;
  }
  return result;
}
