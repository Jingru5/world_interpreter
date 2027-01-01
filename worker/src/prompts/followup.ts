import type { AnalysisResult, SceneType, UserContext } from "@look-understand/shared";
import { buildContextBlock, buildContextInstructions, describeLanguage } from "./context";

export { FOLLOWUP_SYSTEM_PROMPT } from "./system";

const SCENE_SAFETY_NOTES: Partial<Record<SceneType, string>> = {
  medicine:
    "Medicine safety (mandatory): never give personalized dosage decisions and never tell the user to start, stop, or change a medicine. Translate label instructions only. Interaction statements must be well-established and explicitly non-comprehensive. Advise pharmacist or doctor verification for personal decisions.",
  nature:
    "Nature safety (mandatory): never assure that a wild plant, mushroom, berry, or animal is edible or safe to touch. For potentially toxic or dangerous species, include a clear warning.",
  sign: "Sign safety (mandatory): do not make definitive legal or regulatory claims from incomplete signage; explain what the visible sign says and advise confirming with official sources.",
  museum:
    "Museum safety (mandatory): do not invent dates, creators, or provenance; say when something cannot be confirmed from the photo.",
  restaurant:
    "Restaurant note: for allergen or ingredient questions, give likely/common information and advise confirming with the restaurant when a severe allergy is involved.",
  grocery:
    "Grocery note: for allergen questions, rely on the printed label when readable and advise checking the package for serious allergies.",
};

export interface FollowupPromptInput {
  context: UserContext;
  previousResult: AnalysisResult;
  question: string;
}

/** Builds the follow-up prompt, reusing the previous analysis without repeating it wholesale. */
export function buildFollowupPrompt(input: FollowupPromptInput): string {
  const { context, previousResult, question } = input;
  const compactPrevious = {
    scene: previousResult.scene,
    title: previousResult.title,
    subtitle: previousResult.subtitle,
    detectedObjects: previousResult.detectedObjects,
    originalText: previousResult.originalText,
    translation: previousResult.translation,
    bottomLine: previousResult.bottomLine,
    keyPoints: previousResult.keyPoints,
    summary: previousResult.summary,
    sections: previousResult.sections,
    warnings: previousResult.warnings,
    language: previousResult.language,
  };
  const sceneNote = SCENE_SAFETY_NOTES[previousResult.scene];

  const instructions = [
    `Answer in ${describeLanguage(context.targetLanguage)} (${context.targetLanguage}).`,
    "Answer only the follow-up question, concisely (usually 2–6 sentences or a few short bullets). Do not repeat the full analysis.",
    "Re-examine the attached image whenever the question refers to specific text, labels, ingredients, buttons, symbols, or visual details.",
    "If the answer cannot be determined from the image or previous analysis, say so plainly and suggest what to check instead.",
    "Separate what is visible/printed from general knowledge; never fabricate details.",
    "If the previous analysis covered multiple items (collection mode), keep each item's facts separate and attribute them to the correct item; answer about the item asked, or compare/summarize across items for a general question.",
    sceneNote,
    'Return ONLY one JSON object: { "answer": string, "followUpSuggestions": string[] | null, "warnings": string[] | null, "language": string }. followUpSuggestions: 2–3 short related questions in the target language, or null. warnings: only genuinely important safety or uncertainty warnings, or null.',
  ]
    .filter((line): line is string => Boolean(line))
    .map((line) => `- ${line}`)
    .join("\n");

  return [
    buildContextBlock(context),
    `<context_instructions>\n${buildContextInstructions(context)}\n</context_instructions>`,
    `<previous_analysis>\n${JSON.stringify(compactPrevious)}\n</previous_analysis>`,
    `<follow_up_question>\n${question}\n</follow_up_question>`,
    `<answer_instructions>\n${instructions}\n</answer_instructions>`,
  ].join("\n\n");
}
