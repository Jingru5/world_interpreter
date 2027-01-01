import { EVIDENCE_LEVELS, SCENE_TYPES } from "@look-understand/shared";

/**
 * Gemini structured-output schemas (OpenAPI subset used by `generationConfig.responseSchema`).
 * All properties are required; optional values are expressed as nullable and normalized by Zod.
 */
export const geminiAnalysisResponseSchema = {
  type: "OBJECT",
  properties: {
    scene: { type: "STRING", enum: [...SCENE_TYPES] },
    sceneConfidence: { type: "NUMBER" },
    evidenceLevel: { type: "STRING", enum: [...EVIDENCE_LEVELS] },
    detectedObjects: { type: "ARRAY", items: { type: "STRING" } },
    title: { type: "STRING" },
    subtitle: { type: "STRING", nullable: true },
    originalText: { type: "STRING", nullable: true },
    translation: { type: "STRING", nullable: true },
    bottomLine: { type: "STRING", nullable: true },
    keyPoints: { type: "ARRAY", items: { type: "STRING" }, nullable: true },
    summary: { type: "STRING" },
    sections: {
      type: "ARRAY",
      items: {
        type: "OBJECT",
        properties: {
          heading: { type: "STRING" },
          content: { type: "STRING" },
        },
        required: ["heading", "content"],
        propertyOrdering: ["heading", "content"],
      },
    },
    warnings: { type: "ARRAY", items: { type: "STRING" }, nullable: true },
    followUpSuggestions: { type: "ARRAY", items: { type: "STRING" }, nullable: true },
    staffCard: {
      type: "OBJECT",
      nullable: true,
      properties: {
        languageCode: { type: "STRING" },
        languageName: { type: "STRING" },
        greeting: { type: "STRING" },
        greetingTranslation: { type: "STRING" },
        phrases: {
          type: "ARRAY",
          items: {
            type: "OBJECT",
            properties: {
              label: { type: "STRING" },
              text: { type: "STRING" },
              translation: { type: "STRING" },
            },
            required: ["label", "text", "translation"],
            propertyOrdering: ["label", "text", "translation"],
          },
        },
      },
      required: ["languageCode", "languageName", "greeting", "greetingTranslation", "phrases"],
      propertyOrdering: ["languageCode", "languageName", "greeting", "greetingTranslation", "phrases"],
    },
    language: { type: "STRING" },
    unableToIdentify: { type: "BOOLEAN" },
  },
  required: [
    "scene",
    "sceneConfidence",
    "evidenceLevel",
    "detectedObjects",
    "title",
    "subtitle",
    "originalText",
    "translation",
    "bottomLine",
    "keyPoints",
    "summary",
    "sections",
    "warnings",
    "followUpSuggestions",
    "staffCard",
    "language",
    "unableToIdentify",
  ],
  propertyOrdering: [
    "scene",
    "sceneConfidence",
    "evidenceLevel",
    "detectedObjects",
    "title",
    "subtitle",
    "originalText",
    "translation",
    "bottomLine",
    "keyPoints",
    "summary",
    "sections",
    "warnings",
    "followUpSuggestions",
    "staffCard",
    "language",
    "unableToIdentify",
  ],
} as const;

export const geminiFollowupResponseSchema = {
  type: "OBJECT",
  properties: {
    answer: { type: "STRING" },
    followUpSuggestions: { type: "ARRAY", items: { type: "STRING" }, nullable: true },
    warnings: { type: "ARRAY", items: { type: "STRING" }, nullable: true },
    language: { type: "STRING" },
  },
  required: ["answer", "followUpSuggestions", "warnings", "language"],
  propertyOrdering: ["answer", "followUpSuggestions", "warnings", "language"],
} as const;

export const geminiStaffMessageResponseSchema = {
  type: "OBJECT",
  properties: {
    languageCode: { type: "STRING" },
    languageName: { type: "STRING" },
    text: { type: "STRING" },
  },
  required: ["languageCode", "languageName", "text"],
  propertyOrdering: ["languageCode", "languageName", "text"],
} as const;
