import {
  EVIDENCE_LEVELS,
  SCENE_TYPES,
  type AnalysisResult,
  type FollowupResult,
  type StaffCard,
  type StaffMessageResult,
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

const aiStaffPhraseSchema = z.object({
  label: z.string().trim().max(70).default(""),
  text: z.string().trim().max(300).default(""),
  translation: z.string().trim().max(300).default(""),
});

const aiStaffCardSchema = z
  .object({
    languageCode: z.string().trim().min(2).max(24),
    languageName: z.string().trim().min(1).max(40),
    greeting: z.string().trim().min(1).max(300),
    greetingTranslation: z.string().trim().max(300).default(""),
    phrases: z.array(aiStaffPhraseSchema).max(6).default([]),
  })
  .nullable()
  .optional();

const aiKeyPointsSchema = z
  .array(z.string().trim().min(1).max(160))
  .max(6)
  .nullable()
  .optional()
  .transform((items) => {
    const cleaned = (items ?? []).map((item) => item.trim()).filter((item) => item.length > 0).slice(0, 4);
    return cleaned.length > 0 ? cleaned : undefined;
  });

const languageCodeSchema = z
  .string()
  .trim()
  .min(2)
  .max(24)
  .transform((value) => normalizeLanguageCode(value));

function normalizeLanguageCode(raw: string): string {
  const value = raw.trim().replace(/_/g, "-");
  if (/^[A-Za-z]{2,3}(?:-[A-Za-z0-9]{2,8})*$/.test(value)) return value;
  return "en-US";
}

function sanitizeStaffCard(card: z.infer<typeof aiStaffCardSchema>): StaffCard | undefined {
  if (!card) return undefined;
  const greeting = card.greeting.trim().slice(0, 300);
  const greetingTranslation = card.greetingTranslation.trim().slice(0, 300);
  const phrases = card.phrases
    .map((phrase) => {
      const label = phrase.label.trim().slice(0, 70);
      const text = phrase.text.trim().slice(0, 300);
      const translation = phrase.translation.trim().slice(0, 300);
      return {
        label,
        text,
        translation: translation || label,
      };
    })
    .filter((phrase) => phrase.label.length > 0 && phrase.text.length > 0)
    .slice(0, 4);
  const languageName = card.languageName.trim().slice(0, 40);
  if (!greeting || !languageName || phrases.length === 0) return undefined;
  return {
    languageCode: normalizeLanguageCode(card.languageCode),
    languageName,
    greeting,
    greetingTranslation: greetingTranslation || "先向对方说明来意，请对方帮忙。",
    phrases,
  };
}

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
  bottomLine: optionalText(300),
  keyPoints: aiKeyPointsSchema,
  summary: z.string().trim().min(1).max(1200),
  sections: z
    .array(aiSectionSchema)
    .max(12)
    .default([])
    .transform((items) => items.slice(0, 8)),
  warnings: optionalWarnings,
  followUpSuggestions: optionalSuggestions,
  staffCard: aiStaffCardSchema,
  language: z.string().trim().min(2).max(24).optional().default("zh-CN"),
  unableToIdentify: z.boolean().optional().default(false),
});

export type AiAnalysisOutput = z.infer<typeof aiAnalysisSchema>;

const storedStaffCardSchema = z.object({
  languageCode: z.string().trim().min(2).max(24),
  languageName: z.string().trim().min(1).max(40),
  greeting: z.string().trim().min(1).max(300),
  greetingTranslation: z.string().trim().min(1).max(300).optional(),
  phrases: z
    .array(
      z.object({
        label: z.string().trim().min(1).max(70),
        text: z.string().trim().min(1).max(300),
        translation: z.string().trim().min(1).max(300).optional(),
      }),
    )
    .max(6),
});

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
  bottomLine: z.string().trim().min(1).max(300).optional(),
  keyPoints: z.array(z.string().trim().min(1).max(160)).max(6).optional(),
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
  staffCard: storedStaffCardSchema.optional(),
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

export const aiStaffMessageSchema = z.object({
  languageCode: languageCodeSchema,
  languageName: z.string().trim().min(1).max(40),
  text: z.string().trim().min(1).max(500),
});

export type AiStaffMessageOutput = z.infer<typeof aiStaffMessageSchema>;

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
  if (parsed.bottomLine) result.bottomLine = parsed.bottomLine;
  if (parsed.keyPoints && parsed.keyPoints.length > 0) result.keyPoints = parsed.keyPoints;
  if (parsed.warnings && parsed.warnings.length > 0) result.warnings = parsed.warnings;
  if (parsed.followUpSuggestions && parsed.followUpSuggestions.length > 0) {
    result.followUpSuggestions = parsed.followUpSuggestions;
  }
  const staffCard = sanitizeStaffCard(parsed.staffCard);
  if (staffCard) result.staffCard = staffCard;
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

/** Map validated AI translation output to the public StaffMessageResult. */
export function toStaffMessageResult(parsed: AiStaffMessageOutput): StaffMessageResult {
  return {
    languageCode: parsed.languageCode,
    languageName: parsed.languageName,
    localText: parsed.text,
  };
}
