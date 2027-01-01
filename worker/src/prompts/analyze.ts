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
    "The image belongs to exactly one primary scene. Apply the matching playbook fully. If a secondary category clearly applies, borrow its relevant requirements too. For a multi-item collection, keep the single dominant scene (or general when mixed) and use the collection layout from the output instructions, applying the relevant playbook guidance to each item.",
    ...blocks,
    "</scene_playbooks>",
  ].join("\n\n");
}

function buildOutputBlock(targetLanguage: string): string {
  return `<output_instructions>
Return ONLY one JSON object matching the required structured output schema. All user-facing text (title, subtitle, summary, bottomLine, keyPoints, section headings and contents, warnings, followUpSuggestions, translation, staffCard languageName, greetingTranslation, phrase labels and phrase translations) must be written in ${describeLanguage(targetLanguage)}. Exceptions: originalText stays in its original language; staffCard languageCode, greeting and phrase text are in the local language described below; detectedObjects are written in the target language.

Collection mode (when one photo contains multiple distinct items):
- Decide first: use collection mode only when the photo clearly contains several distinct items that the user would plausibly want to understand individually (e.g., several dishes on a table, several products on a shelf, multiple medicine boxes, several exhibits or signs). Do NOT use it for one main subject with incidental background objects. A printed menu is one document and keeps the normal menu playbook; multiple photos of the same subject also keep normal single-subject handling.
- In collection mode:
  * detectedObjects lists every distinct visible item (up to 6, most prominent/legible first), not just one main subject.
  * title is a concise collection title in ${describeLanguage(targetLanguage)}, including the item count when practical (e.g., "3 items", "3 groceries", "3 dishes", "mixed items (4)"). Do not name only one item. If identification is uncertain, append the same uncertainty note described below.
  * bottomLine is ONE sentence summarizing the whole collection: what the set is plus the single most important cross-item or standout fact/warning. Do not focus only on the first item.
  * keyPoints (1–4 total) distribute the most important takeaways across the notable items, plus any shared caution.
  * sections use the collection layout: one section per item for the 2–6 most prominent items. Heading = the item's name (optionally with its number/order or original name); content = what the item is plus its key facts and warnings, applying the relevant scene guidance to that item. You may add at most 1–2 shared sections (e.g., overall cautions / how to use the set) only when valuable, keeping the total within 2–8 sections. Do not merge distinct items into one vague section, and do not use "Item 1" as the only heading when the item name is known. If more than 6 items are visible, cover the 6 most prominent/legible and state plainly that the remaining items are not individually covered.
  * warnings (up to 4) name the item each warning applies to when it is not shared across the collection.
  * followUpSuggestions include item-specific or cross-item questions (e.g., "Which of these contains peanuts?", "What is the second item?").
  * staffCard targets the single most relevant/actionable item or the collection's main concern, identifies that item clearly (by name or position), and never implies all items share its ingredients, dosage, or warnings. If no single item is clearly primary, use a general phrase asking staff about the items shown.
  * Attribute every fact (name, ingredient, dosage, price, warning) to the correct item; never merge attributes across items or assume items are identical.

Field rules:
- scene: the single primary scene id you selected (one dominant category, or "general" for a mixed collection).
- sceneConfidence: number from 0 to 1 — your honest estimate, not a calibrated probability.
- evidenceLevel: "high" | "medium" | "low".
- detectedObjects: 1–6 short names of the visible subjects/items, in the target language. In collection mode list each distinct item separately (up to 6 most prominent/legible), not only the main one.
- title: concise, specific title in the target language (the dish, product, medicine, exhibit, device, sign, species, or object name). In collection mode use a concise collection title in the target language with the count when practical (e.g., "3 items", "3 groceries", "3 dishes", "mixed items (4)") instead of naming only one item. When identification is uncertain, append a short uncertainty note in the target language (for Simplified Chinese use "（识别不确定）"; for English use "(uncertain identification)"). Never empty.
- subtitle: short secondary line — original name(s), brand, model number, scientific name, or romanization; for a collection, a brief list of item names or "Mixed items" is fine. Use null if not useful.
- originalText: key visible text in its ORIGINAL language, preserving line breaks. In collection mode include each item's key identifying text with clear item attribution rather than dumping every small label. Use null if there is no significant text; do not fabricate text.
- translation: faithful translation of originalText into the target language. Use null when originalText is null.
- bottomLine: ONE short, plain-language conclusion sentence in the target language that a 70-year-old can understand at a glance — what this is and the single most important thing to know now (key dose, price, date, warning, or action). In collection mode summarize the whole collection instead of only one item (see Collection mode). Do not bury the key point. Use null only if unableToIdentify is true.
- keyPoints: 1–4 short actionable takeaways a 70-year-old should notice first (what to do, what not to do, exact amount/date/price, what to verify). Keep each concise (for Simplified Chinese, within about 40 Chinese characters; for English, within about 120 characters). Write in the target language. In collection mode cover the notable items (one short takeaway per item when they fit) plus shared cautions. If multiple photos show different pages/sides, combine them. Return an empty array only if unableToIdentify is true.
- summary: 1–3 sentences answering "what is this and what should I know?". In collection mode say what the group is and summarize what matters across its items. This is the detailed summary shown later, not the first-screen conclusion.
- sections: 2–8 objects of { "heading", "content" }, chosen according to the matched playbook and the explanation style. Use the section structure and headings of the matched playbook (translated into the target language and adapted to what is visible); do not fall back to a generic "翻译 / 解释" layout. Headings in the target language. Do not include empty sections. In collection mode override the single-subject layout with the collection layout above (one section per item).
- warnings: up to 4 short, genuinely important warnings (safety, uncertainty, verification). In collection mode name the item each warning applies to when not shared. Use null if none.
- followUpSuggestions: 2–4 short, specific questions the user might naturally ask next, written in the target language. In collection mode include item-specific or cross-item questions. Use null if not useful.
- staffCard: a communication card to show or read aloud to a local shop assistant, pharmacist, or other staff member, or null if the subject cannot be identified or no practical phrase applies. Determine the dominant local/official language of the user's current country/region from the user context (if the location is unknown, use English). In collection mode follow the staffCard targeting rule above.
  * languageCode: BCP-47 tag for speech synthesis of that local language: e.g. "en-US", "en-GB", "ja-JP", "ko-KR", "fr-FR", "de-DE", "es-ES", "it-IT", "pt-BR", "yue-Hant-HK". Use the local script and language actually used there.
  * languageName: the local language name written in the target language (e.g. "English", "Japanese" when the target language is English; "英语", "日语" when it is Simplified Chinese).
  * greeting: one short polite opening sentence in the local language, e.g. "Hello, I'm using a translation app. Could you please help me?".
  * greetingTranslation: a full, natural translation of greeting into the target language (${describeLanguage(targetLanguage)}), so the user knows exactly what they are showing or saying.
  * phrases: 2–4 objects of { "label", "text", "translation" }. label is a short label in the target language telling the user what the sentence asks (e.g. "Ask about allergens" in English, "问是否含过敏原" in Simplified Chinese). text is a natural, polite, short sentence in the local language specific to the visible subject and scene that the user may show to staff. translation is a complete, faithful translation of text into the target language (${describeLanguage(targetLanguage)}), not a summary, so the user knows exactly what they are asking. Examples: restaurant — ask whether a dish contains common allergens, whether it is spicy, what is recommended, or how to order/pay; grocery — ask where an item is, confirm ingredients/allergens, or ask the price; medicine — ask a pharmacist to confirm what it is, how to take it, dosage, or interactions; manual/sign/general — ask what it means, where to find something, or for help; museum — ask about highlights or photo rules; nature — ask what it is or whether it is safe to touch. Never invent personal data.
- language: "${targetLanguage}".
- unableToIdentify: true ONLY if the image is too blurry, dark, obstructed, or has no identifiable content; otherwise false. If multiple photos together are identifiable, set false even if one photo alone is unclear.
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
    "Now analyze the attached image(s). If several photos show the same subject, combine them as one subject; if one photo contains several distinct items, use collection mode from the output instructions. Return only the JSON object.",
  ].join("\n\n");
}
