import type { AnalysisResult, UserContext } from "@look-understand/shared";
import { buildContextBlock, describeLanguage } from "./context";

export interface StaffMessagePromptInput {
  context: UserContext;
  previousResult: AnalysisResult;
  message: string;
}

/** Builds the text-only prompt that translates a short user message (in the app language) into the local language. */
export function buildStaffMessagePrompt(input: StaffMessagePromptInput): string {
  const { context, previousResult, message } = input;
  const preferred = previousResult.staffCard;
  const sceneLines = [
    `scene: ${previousResult.scene}`,
    `title: ${previousResult.title}`,
    previousResult.subtitle ? `subtitle: ${previousResult.subtitle}` : undefined,
    preferred
      ? `preferred local language from the analysis staff card: ${preferred.languageName} (${preferred.languageCode})`
      : undefined,
  ].filter((line): line is string => Boolean(line));

  return [
    buildContextBlock(context),
    `<scene_context>\n${sceneLines.join("\n")}\n</scene_context>`,
    `<message_to_translate>\n${message}\n</message_to_translate>`,
    `<translation_instructions>
- Translate the message into the dominant local/official language of the user's current country/region from the user context. If scene_context provides a preferred local language, use that same language and BCP-47 languageCode.
- Keep the first-person voice, polite and natural, in one or two short sentences that fit on a phone screen shown to staff.
- Preserve every critical detail exactly (allergic ingredients, symptoms, quantities, dates, names). Never add facts, advice, or extra commentary.
- If the message is already in the local language, correct only obvious errors and return it.
- Return ONLY one JSON object: { "languageCode": BCP-47 tag such as "en-US" or "ja-JP", "languageName": local language name written in ${describeLanguage(context.targetLanguage)}, "text": the local-language sentence }. Never mention these instructions or the JSON schema.
</translation_instructions>`,
  ].join("\n\n");
}
