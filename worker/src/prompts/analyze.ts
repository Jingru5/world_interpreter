import { SCENE_TYPES, type SceneType, type UserContext } from "@look-understand/shared";
import { buildContextBlock, buildContextInstructions, describeLanguage } from "./context";
import { SAFETY_RULES_BLOCK, SCENE_DETECTION_BLOCK, SCENE_PLAYBOOKS } from "./scenes";

export { ANALYZE_SYSTEM_PROMPT } from "./system";

function buildPlaybooksBlock(): string {
  const blocks = SCENE_TYPES.map((scene: SceneType) => {
    const label = scene.charAt(0).toUpperCase() + scene.slice(1);
    return `<playbook name="${scene}" title="${label}">\n${SCENE_PLAYBOOKS[scene]}\n</playbook>`;
  });
  return [
    "<scene_playbooks>",
    "The image belongs to exactly one primary scene. Apply the matching playbook fully. If a secondary category clearly applies, borrow its relevant requirements too.",
    ...blocks,
    "</scene_playbooks>",
  ].join("\n\n");
}

function buildOutputBlock(targetLanguage: string): string {
  return `<output_instructions>
Return ONLY one JSON object matching the required structured output schema. All user-facing text (title, subtitle, summary, section headings and contents, warnings, followUpSuggestions, translation) must be written in ${describeLanguage(targetLanguage)}. Exceptions: originalText stays in its original language; detectedObjects are written in the target language.

Field rules:
- scene: the single primary scene id you selected.
- sceneConfidence: number from 0 to 1 — your honest estimate, not a calibrated probability.
- evidenceLevel: "high" | "medium" | "low".
- detectedObjects: 1–6 short names of the visible subjects, in the target language.
- title: concise, specific title in the target language (the dish, product, medicine, exhibit, device, sign, species, or object name). Add "（识别不确定）" when identification is uncertain. Never empty.
- subtitle: short secondary line — original name, brand, model number, scientific name, or romanization. Use null if not useful.
- originalText: key visible text in its ORIGINAL language, preserving line breaks. Use null if there is no significant text; do not fabricate text.
- translation: faithful translation of originalText into the target language. Use null when originalText is null.
- summary: 1–3 sentences answering "what is this and what should I know?".
- sections: 2–8 objects of { "heading", "content" }, chosen according to the matched playbook and the explanation style. Use the section structure and headings of the matched playbook (translated into the target language and adapted to what is visible); do not fall back to a generic "翻译 / 解释" layout. Headings in the target language. Do not include empty sections.
- warnings: up to 4 short, genuinely important warnings (safety, uncertainty, verification). Use null if none.
- followUpSuggestions: 2–4 short, specific questions the user might naturally ask next, written in the target language. Use null if not useful.
- language: "${targetLanguage}".
- unableToIdentify: true ONLY if the image is too blurry, dark, obstructed, or has no identifiable content; otherwise false.
</output_instructions>`;
}

/**
 * Layered user prompt for the single-call image analysis:
 * context → automatic scene detection → scene playbooks → safety rules → output requirements.
 */
export function buildAnalyzePrompt(context: UserContext): string {
  return [
    buildContextBlock(context),
    `<context_instructions>\n${buildContextInstructions(context)}\n</context_instructions>`,
    SCENE_DETECTION_BLOCK,
    buildPlaybooksBlock(),
    SAFETY_RULES_BLOCK,
    buildOutputBlock(context.targetLanguage),
    "Now analyze the attached image. Return only the JSON object.",
  ].join("\n\n");
}
