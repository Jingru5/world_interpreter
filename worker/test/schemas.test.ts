import { describe, expect, it } from "vitest";
import {
  aiAnalysisSchema,
  aiFollowupResultSchema,
  analysisResultSchema,
  toAnalysisResult,
} from "../src/schemas/analysis";
import { userContextSchema } from "../src/schemas/context";
import { analyzeRequestSchema, followupRequestSchema } from "../src/schemas/request";
import {
  SAMPLE_AI_ANALYSIS,
  SAMPLE_AI_FOLLOWUP,
  SAMPLE_ANALYSIS_RESULT,
  makeAnalyzeBody,
  makeContext,
  makeFollowupBody,
} from "./helpers";

describe("aiAnalysisSchema", () => {
  it("accepts the structured AI payload and normalizes nullable fields", () => {
    const parsed = aiAnalysisSchema.safeParse(SAMPLE_AI_ANALYSIS);
    expect(parsed.success).toBe(true);
    if (!parsed.success) return;
    expect(parsed.data.scene).toBe("restaurant");
    expect(parsed.data.warnings).toBeUndefined();
    expect(parsed.data.followUpSuggestions).toEqual(["这道菜辣吗？", "里面有猪肉吗？"]);
    expect(parsed.data.unableToIdentify).toBe(false);

    const result = toAnalysisResult(parsed.data, "zh-CN");
    expect(result.language).toBe("zh-CN");
    expect(result.warnings).toBeUndefined();
    expect(result.subtitle).toBe("豚骨ラーメン");
    expect(result.sceneConfidence).toBe(0.92);
  });

  it("normalizes confidence given as a percentage and rounds to two decimals", () => {
    const parsed = aiAnalysisSchema.safeParse({ ...SAMPLE_AI_ANALYSIS, sceneConfidence: 87 });
    expect(parsed.success).toBe(true);
    if (parsed.success) expect(toAnalysisResult(parsed.data, "zh-CN").sceneConfidence).toBe(0.87);

    const odd = aiAnalysisSchema.safeParse({ ...SAMPLE_AI_ANALYSIS, sceneConfidence: 0.876543 });
    if (odd.success) expect(toAnalysisResult(odd.data, "zh-CN").sceneConfidence).toBe(0.88);
  });

  it("rejects invalid scene types and out-of-range confidence", () => {
    expect(aiAnalysisSchema.safeParse({ ...SAMPLE_AI_ANALYSIS, scene: "space" }).success).toBe(false);
    expect(aiAnalysisSchema.safeParse({ ...SAMPLE_AI_ANALYSIS, sceneConfidence: 250 }).success).toBe(false);
    expect(aiAnalysisSchema.safeParse({ ...SAMPLE_AI_ANALYSIS, sceneConfidence: -1 }).success).toBe(false);
  });

  it("requires a non-empty title and summary", () => {
    expect(aiAnalysisSchema.safeParse({ ...SAMPLE_AI_ANALYSIS, title: "" }).success).toBe(false);
    expect(aiAnalysisSchema.safeParse({ ...SAMPLE_AI_ANALYSIS, title: "   " }).success).toBe(false);
    expect(aiAnalysisSchema.safeParse({ ...SAMPLE_AI_ANALYSIS, summary: "" }).success).toBe(false);
  });

  it("drops empty strings, empty arrays, and blank suggestion entries", () => {
    const parsed = aiAnalysisSchema.safeParse({
      ...SAMPLE_AI_ANALYSIS,
      subtitle: "",
      originalText: "  ",
      sections: [{ heading: "标题", content: "内容" }],
      warnings: ["  ", "请咨询药师"],
      followUpSuggestions: ["", "   ", "还有别的吗？"],
    });
    expect(parsed.success).toBe(true);
    if (!parsed.success) return;
    const result = toAnalysisResult(parsed.data, "zh-CN");
    expect(result.subtitle).toBeUndefined();
    expect(result.originalText).toBeUndefined();
    expect(result.warnings).toEqual(["请咨询药师"]);
    expect(result.followUpSuggestions).toEqual(["还有别的吗？"]);
  });

  it("tolerates missing optional fields from the model", () => {
    const minimal = {
      ...SAMPLE_AI_ANALYSIS,
      subtitle: undefined,
      originalText: undefined,
      translation: undefined,
      warnings: undefined,
      followUpSuggestions: undefined,
      detectedObjects: undefined,
      sections: undefined,
      language: undefined,
      unableToIdentify: undefined,
    };
    const parsed = aiAnalysisSchema.safeParse(minimal);
    expect(parsed.success).toBe(true);
    if (!parsed.success) return;
    const result = toAnalysisResult(parsed.data, "zh-CN");
    expect(result.detectedObjects).toEqual([]);
    expect(result.sections).toEqual([]);
    expect(result.language).toBe("zh-CN");
  });

  it("always uses the requested target language, not the model-reported one", () => {
    const parsed = aiAnalysisSchema.safeParse({ ...SAMPLE_AI_ANALYSIS, language: "en" });
    expect(parsed.success).toBe(true);
    if (parsed.success) expect(toAnalysisResult(parsed.data, "zh-CN").language).toBe("zh-CN");
  });

  it("caps the number of sections and detected objects", () => {
    const manySections = Array.from({ length: 12 }, (_, i) => ({ heading: `标题${i}`, content: "内容" }));
    const parsed = aiAnalysisSchema.safeParse({
      ...SAMPLE_AI_ANALYSIS,
      sections: manySections,
      detectedObjects: Array.from({ length: 12 }, (_, i) => `物体${i}`),
    });
    expect(parsed.success).toBe(true);
    if (!parsed.success) return;
    expect(parsed.data.sections).toHaveLength(8);
    expect(parsed.data.detectedObjects).toHaveLength(8);
  });
});

describe("aiFollowupResultSchema", () => {
  it("validates follow-up output and maps optional arrays", () => {
    const parsed = aiFollowupResultSchema.safeParse(SAMPLE_AI_FOLLOWUP);
    expect(parsed.success).toBe(true);
    if (!parsed.success) return;
    expect(parsed.data.answer).toContain("不辣");
    expect(parsed.data.warnings).toBeUndefined();
    expect(parsed.data.followUpSuggestions).toEqual(["汤底是怎么做的？"]);
  });

  it("rejects an empty answer", () => {
    expect(aiFollowupResultSchema.safeParse({ ...SAMPLE_AI_FOLLOWUP, answer: "" }).success).toBe(false);
  });
});

describe("analysisResultSchema (previousResult validation)", () => {
  it("accepts a valid AnalysisResult", () => {
    expect(analysisResultSchema.safeParse(SAMPLE_ANALYSIS_RESULT).success).toBe(true);
  });

  it("rejects tampered or oversized fields", () => {
    expect(analysisResultSchema.safeParse({ ...SAMPLE_ANALYSIS_RESULT, scene: "invalid" }).success).toBe(false);
    expect(analysisResultSchema.safeParse({ ...SAMPLE_ANALYSIS_RESULT, summary: "x".repeat(1600) }).success).toBe(false);
    expect(analysisResultSchema.safeParse({ ...SAMPLE_ANALYSIS_RESULT, sections: "nope" }).success).toBe(false);
  });
});

describe("userContextSchema", () => {
  it("accepts a full context", () => {
    const parsed = userContextSchema.safeParse(makeContext());
    expect(parsed.success).toBe(true);
    if (parsed.success) {
      expect(parsed.data.location.city).toBe("新宿区");
      expect(parsed.data.preferences.explanationStyle).toBe("normal");
    }
  });

  it("applies defaults for missing preference fields and optional location fields", () => {
    const parsed = userContextSchema.safeParse({
      targetLanguage: "zh-CN",
      location: { country: "中国", source: "manual" },
      temporal: { localDateTime: "2027-01-01T20:15:00+08:00", timezone: "Asia/Shanghai" },
      preferences: {},
    });
    expect(parsed.success).toBe(true);
    if (!parsed.success) return;
    expect(parsed.data.location.region).toBe("");
    expect(parsed.data.location.city).toBeUndefined();
    expect(parsed.data.preferences).toEqual({
      explanationStyle: "normal",
      culturalContext: true,
      dateTimeAwareness: true,
      seasonalContext: true,
      localEvents: true,
    });
  });

  it("rejects invalid date/time formats, languages, and preferences", () => {
    const base = makeContext();
    expect(
      userContextSchema.safeParse({ ...base, temporal: { ...base.temporal, localDateTime: "tomorrow" } }).success,
    ).toBe(false);
    expect(userContextSchema.safeParse({ ...base, targetLanguage: "zh_CN!" }).success).toBe(false);
    expect(userContextSchema.safeParse({ ...base, location: { ...base.location, source: "satellite" } }).success).toBe(false);
    expect(
      userContextSchema.safeParse({ ...base, preferences: { ...base.preferences, explanationStyle: "verbose" } }).success,
    ).toBe(false);
    expect(userContextSchema.safeParse({ ...base, location: { ...base.location, country: "" } }).success).toBe(false);
  });
});

describe("request schemas", () => {
  it("validates analyze requests", () => {
    expect(analyzeRequestSchema.safeParse(makeAnalyzeBody()).success).toBe(true);
    expect(analyzeRequestSchema.safeParse({ image: "x" }).success).toBe(false);
    expect(analyzeRequestSchema.safeParse(makeAnalyzeBody({ image: 123 })).success).toBe(false);
  });

  it("validates follow-up requests including question length", () => {
    expect(followupRequestSchema.safeParse(makeFollowupBody()).success).toBe(true);
    expect(followupRequestSchema.safeParse(makeFollowupBody({ question: "  " })).success).toBe(false);
    expect(followupRequestSchema.safeParse(makeFollowupBody({ question: "问".repeat(301) })).success).toBe(false);
    expect(followupRequestSchema.safeParse(makeFollowupBody({ previousResult: { scene: "x" } })).success).toBe(false);
  });
});
