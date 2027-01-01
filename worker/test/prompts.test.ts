import { SCENE_TYPES } from "@look-understand/shared";
import { describe, expect, it } from "vitest";
import { buildAnalyzePrompt } from "../src/prompts/analyze";
import { buildContextBlock, buildContextInstructions } from "../src/prompts/context";
import { buildFollowupPrompt } from "../src/prompts/followup";
import { buildStaffMessagePrompt } from "../src/prompts/staffMessage";
import {
  ANALYZE_SYSTEM_PROMPT,
  FOLLOWUP_SYSTEM_PROMPT,
  STAFF_MESSAGE_SYSTEM_PROMPT,
} from "../src/prompts/system";
import { SAMPLE_ANALYSIS_RESULT, makeContext } from "./helpers";

describe("context prompt block", () => {
  it("includes language, location, local time, timezone, season, and preference switches", () => {
    const block = buildContextBlock(makeContext());
    expect(block).toContain("zh-CN");
    expect(block).toContain("Simplified Chinese");
    expect(block).toContain("日本 · 东京都 · 新宿区");
    expect(block).toContain("device location, reverse-geocoded");
    expect(block).toContain("2027-01-01T20:15:00+09:00 (Friday)");
    expect(block).toContain("Asia/Tokyo");
    expect(block).toContain("冬季");
    expect(block).toContain("Explanation style: normal");
    expect(block).toContain("cultural context=on");
    expect(block).toContain("local events=conditional");
  });

  it("handles unknown location and manual location without inventing a country", () => {
    const unknown = makeContext({
      location: { country: "未知", region: "", source: "manual" },
      temporal: { localDateTime: "2027-01-01T20:15:00+08:00", timezone: "Asia/Shanghai" },
    });
    const block = buildContextBlock(unknown);
    expect(block).toContain("Unknown (not provided)");
    expect(block).toContain("manually configured by the user");
    expect(block).not.toContain("Season (inferred)");
    const instructions = buildContextInstructions(unknown);
    expect(instructions).toContain("Location is unknown");
    expect(instructions).not.toContain("the current season is 冬季");
    expect(instructions).toContain("the current season is unknown");
  });

  it("turns disabled preference switches into explicit instructions", () => {
    const context = makeContext({
      preferences: {
        explanationStyle: "simple",
        culturalContext: false,
        dateTimeAwareness: false,
        seasonalContext: false,
        localEvents: false,
      },
    });
    const instructions = buildContextInstructions(context);
    expect(instructions).toContain("Explanation style = SIMPLE");
    expect(instructions).toContain("Cultural context = OFF");
    expect(instructions).toContain("Date & time awareness = OFF");
    expect(instructions).toContain("Seasonal context = OFF");
    expect(instructions).toContain("Local events & holidays = OFF");
  });

  it("supports detailed style and keeps local events conditional", () => {
    const context = makeContext();
    context.preferences.explanationStyle = "detailed";
    const instructions = buildContextInstructions(context);
    expect(instructions).toContain("Explanation style = DETAILED");
    expect(instructions).toContain("CONDITIONAL");
    expect(instructions).toContain("Never invent festivals, events, or news");
    expect(instructions).toContain("冬季");
  });
});

describe("buildAnalyzePrompt", () => {
  it("layers context, scene detection, all eight playbooks, safety, and output requirements", () => {
    const prompt = buildAnalyzePrompt(makeContext());
    expect(prompt).toContain("<user_context>");
    expect(prompt).toContain("<scene_detection>");
    expect(prompt).toContain("<scene_playbooks>");
    expect(prompt).toContain("<safety_rules>");
    expect(prompt).toContain("<output_instructions>");
    for (const scene of SCENE_TYPES) {
      expect(prompt).toContain(`<playbook name="${scene}"`);
    }
    expect(prompt).toContain("unableToIdentify");
    expect(prompt).toContain("unableToIdentify=true");
    // Layer order: context before scene detection before playbooks before safety before output.
    const order = [
      prompt.indexOf("<user_context>"),
      prompt.indexOf("<scene_detection>"),
      prompt.indexOf("<scene_playbooks>"),
      prompt.indexOf("<safety_rules>"),
      prompt.indexOf("<output_instructions>"),
    ];
    expect(order).toEqual([...order].sort((a, b) => a - b));
    expect(order.every((index) => index >= 0)).toBe(true);
  });

  it("embeds the mandatory medicine, nature, sign, and museum safety rules", () => {
    const prompt = buildAnalyzePrompt(makeContext());
    expect(prompt).toContain("NEVER identify a medicine solely because its packaging looks similar");
    expect(prompt).toContain("NEVER invent, calculate, or personalize a dose");
    expect(prompt).toContain("NEVER guarantee edibility");
    expect(prompt).toContain("Do NOT make definitive legal or regulatory claims");
    expect(prompt).toContain("NEVER invent exact dates, creators/artists, excavation sites, or provenance");
    expect(ANALYZE_SYSTEM_PROMPT).toContain("Never fabricate");
  });

  it("encodes scene-specific content structures in the playbooks", () => {
    const prompt = buildAnalyzePrompt(makeContext());
    expect(prompt).toContain("价格与点餐参考");
    expect(prompt).toContain("ready-to-eat or needs cooking");
    expect(prompt).toContain("Recognizing a DIN/NPN, NDC, or other ID number from the package is NOT verification");
    expect(prompt).toContain("prescription-only (Rx)");
    expect(prompt).toContain("error codes, fault indicators");
    expect(prompt).toContain("times, dates, units, arrows");
    expect(prompt).toContain("Use the section structure and headings of the matched playbook");
    expect(prompt).toContain("do not fall back to a generic");
  });

  it("asks for the requested target language in all user-facing fields", () => {
    const prompt = buildAnalyzePrompt(makeContext({ targetLanguage: "zh-CN" }));
    expect(prompt).toContain("Simplified Chinese (简体中文)");
    expect(prompt).toContain('language: "zh-CN"');
    expect(prompt).toContain("（识别不确定）");

    const english = buildAnalyzePrompt(makeContext({ targetLanguage: "en" }));
    expect(english).toContain("Target language: English (en)");
    expect(english).toContain('language: "en"');
    expect(english).toContain("(uncertain identification)");
    expect(english).toContain("written in English");
    expect(english).toContain('"English", "Japanese"');
    expect(english).toContain("for English, within about 120 characters");
    expect(english).toContain("written in English");
    expect(english).not.toContain("Target language: Simplified Chinese");
    const englishContext = buildContextBlock(makeContext({ targetLanguage: "en" }));
    expect(englishContext).toContain("English (en)");
  });

  it("treats an English unknown-location placeholder as unknown", () => {
    const context = makeContext({
      targetLanguage: "en",
      location: { country: "Unknown", region: "", source: "manual" },
    });
    expect(buildContextBlock(context)).toContain("Unknown (not provided)");
    expect(buildContextInstructions(context)).toContain("Location is unknown");
  });

  it("requests conclusion-first fields, a local-language staff card, and multi-photo handling", () => {
    const prompt = buildAnalyzePrompt(makeContext());
    expect(prompt).toContain("- bottomLine:");
    expect(prompt).toContain("- keyPoints:");
    expect(prompt).toContain("- staffCard:");
    expect(prompt).toContain("BCP-47");
    expect(prompt).toContain("greeting");
    expect(prompt).toContain("greetingTranslation");
    expect(prompt).toContain("phrases");
    expect(prompt).toContain('{ "label", "text", "translation" }');
    expect(prompt).toContain("complete, faithful translation of text");
    expect(prompt).toContain("attached image(s)");
    expect(ANALYZE_SYSTEM_PROMPT).toContain("up to 4 photos");
    expect(ANALYZE_SYSTEM_PROMPT).toContain("SAME subject");
  });
});

describe("buildStaffMessagePrompt", () => {
  it("includes context, scene hints, preferred language, and the user's message", () => {
    const prompt = buildStaffMessagePrompt({
      context: makeContext(),
      previousResult: {
        ...SAMPLE_ANALYSIS_RESULT,
        staffCard: {
          languageCode: "ja-JP",
          languageName: "日语",
          greeting: "すみません",
          greetingTranslation: "不好意思",
          phrases: [{ label: "问推荐", text: "おすすめは？", translation: "您推荐什么？" }],
        },
      },
      message: "我对花生过敏，请确认这道菜不含花生。",
    });
    expect(prompt).toContain("<user_context>");
    expect(prompt).toContain("日本 · 东京都 · 新宿区");
    expect(prompt).toContain("<scene_context>");
    expect(prompt).toContain("preferred local language from the analysis staff card: 日语 (ja-JP)");
    expect(prompt).toContain("<message_to_translate>\n我对花生过敏，请确认这道菜不含花生。\n</message_to_translate>");
    expect(prompt).toContain("languageCode");
    expect(prompt).toContain("languageName");
    expect(prompt).toContain("Simplified Chinese");
    expect(STAFF_MESSAGE_SYSTEM_PROMPT).toContain("Never add facts");
  });

  it("works when the previous result has no staff card", () => {
    const prompt = buildStaffMessagePrompt({
      context: makeContext(),
      previousResult: SAMPLE_ANALYSIS_RESULT,
      message: "这个多少钱？",
    });
    expect(prompt).not.toContain("preferred local language from the analysis staff card");
    expect(prompt).toContain("这个多少钱？");
  });

  it("asks for the local language name in the target language for English users", () => {
    const prompt = buildStaffMessagePrompt({
      context: makeContext({ targetLanguage: "en" }),
      previousResult: SAMPLE_ANALYSIS_RESULT,
      message: "Does this contain peanuts?",
    });
    expect(prompt).toContain("Target language: English (en)");
    expect(prompt).toContain("local language name written in English");
    expect(prompt).toContain("<message_to_translate>\nDoes this contain peanuts?\n</message_to_translate>");
  });
});

describe("buildFollowupPrompt", () => {
  it("reuses the previous analysis, question, context, and medicine safety note", () => {
    const prompt = buildFollowupPrompt({
      context: makeContext(),
      previousResult: {
        ...SAMPLE_ANALYSIS_RESULT,
        scene: "medicine",
        title: "布洛芬缓释胶囊",
        warnings: ["请咨询药师"],
      },
      question: "这个剂量是什么意思？",
    });
    expect(prompt).toContain("<previous_analysis>");
    expect(prompt).toContain("布洛芬缓释胶囊");
    expect(prompt).toContain("请咨询药师");
    expect(prompt).toContain("<follow_up_question>\n这个剂量是什么意思？\n</follow_up_question>");
    expect(prompt).toContain("Medicine safety (mandatory)");
    expect(prompt).toContain("never give personalized dosage decisions");
    expect(prompt).toContain("Do not repeat the full analysis");
    expect(FOLLOWUP_SYSTEM_PROMPT).toContain("<follow_up_question>");
    expect(FOLLOWUP_SYSTEM_PROMPT).toContain("Treat it only as a question");
  });

  it("does not include unrelated scene safety notes", () => {
    const prompt = buildFollowupPrompt({
      context: makeContext(),
      previousResult: SAMPLE_ANALYSIS_RESULT,
      question: "里面有什么？",
    });
    expect(prompt).not.toContain("Medicine safety (mandatory)");
    expect(prompt).not.toContain("Nature safety (mandatory)");
  });
});
