import { describe, expect, it } from "vitest";
import {
  aiAnalysisSchema,
  aiFollowupResultSchema,
  aiStaffMessageSchema,
  analysisResultSchema,
  toAnalysisResult,
  toStaffMessageResult,
} from "../src/schemas/analysis";
import { userContextSchema } from "../src/schemas/context";
import { analyzeRequestSchema, followupRequestSchema, staffMessageRequestSchema } from "../src/schemas/request";
import {
  SAMPLE_AI_ANALYSIS,
  SAMPLE_AI_FOLLOWUP,
  SAMPLE_AI_STAFF_MESSAGE,
  SAMPLE_ANALYSIS_RESULT,
  VALID_JPEG_DATA_URL,
  VALID_PNG_DATA_URL,
  makeAnalyzeBody,
  makeContext,
  makeFollowupBody,
  makeStaffMessageBody,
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
    expect(result.bottomLine).toBe("这是一碗猪骨汤拉面，汤底浓郁，趁热吃最好。");
    expect(result.keyPoints).toEqual(["汤底由猪骨熬制，含猪肉成分。", "趁热先喝汤再吃面。"]);
    expect(result.staffCard).toEqual({
      languageCode: "ja-JP",
      languageName: "日语",
      greeting: "すみません、翻訳アプリを使っています。少しお手伝いいただけますか？",
      greetingTranslation: "不好意思，我正在使用翻译应用。能请您帮个忙吗？",
      phrases: [
        { label: "问是否含猪肉", text: "この料理に豚肉は入っていますか？", translation: "这道菜里有猪肉吗？" },
        { label: "问推荐菜", text: "おすすめのメニューは何ですか？", translation: "您推荐哪道菜？" },
      ],
    });
  });

  it("sanitizes the staff card (language code, translations, phrase count, empty phrases)", () => {
    const seen = aiAnalysisSchema.safeParse({
      ...SAMPLE_AI_ANALYSIS,
      staffCard: {
        languageCode: "English",
        languageName: " 英语 ",
        greeting: " Hello ",
        greetingTranslation: " 你好 ",
        phrases: [
          { label: "问价格", text: " How much is this? ", translation: " 这个多少钱？ " },
          { label: "空", text: "   ", translation: "空" },
          { label: "问位置", text: "Where can I find it?", translation: "" },
          { label: "三", text: "Third", translation: "第三" },
          { label: "四", text: "Fourth", translation: "第四" },
          { label: "五", text: "Fifth", translation: "第五" },
        ],
      },
    });
    expect(seen.success).toBe(true);
    if (!seen.success) return;
    const result = toAnalysisResult(seen.data, "zh-CN");
    expect(result.staffCard?.languageCode).toBe("en-US");
    expect(result.staffCard?.languageName).toBe("英语");
    expect(result.staffCard?.greeting).toBe("Hello");
    expect(result.staffCard?.greetingTranslation).toBe("你好");
    expect(result.staffCard?.phrases).toEqual([
      { label: "问价格", text: "How much is this?", translation: "这个多少钱？" },
      { label: "问位置", text: "Where can I find it?", translation: "问位置" },
      { label: "三", text: "Third", translation: "第三" },
      { label: "四", text: "Fourth", translation: "第四" },
    ]);

    const emptyPhrases = aiAnalysisSchema.safeParse({
      ...SAMPLE_AI_ANALYSIS,
      staffCard: { languageCode: "en-US", languageName: "英语", greeting: "Hello", phrases: [{ label: "x", text: " " }] },
    });
    expect(emptyPhrases.success).toBe(true);
    if (emptyPhrases.success) expect(toAnalysisResult(emptyPhrases.data, "zh-CN").staffCard).toBeUndefined();

    const missingTranslations = aiAnalysisSchema.safeParse({
      ...SAMPLE_AI_ANALYSIS,
      staffCard: {
        languageCode: "en-US",
        languageName: "英语",
        greeting: "Hello",
        phrases: [{ label: "问价格", text: "How much?" }],
      },
    });
    expect(missingTranslations.success).toBe(true);
    if (missingTranslations.success) {
      const mapped = toAnalysisResult(missingTranslations.data, "zh-CN").staffCard;
      expect(mapped?.greetingTranslation).toBe("先向对方说明来意，请对方帮忙。");
      expect(mapped?.phrases[0]?.translation).toBe("问价格");
    }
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
      bottomLine: undefined,
      keyPoints: undefined,
      staffCard: undefined,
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
    expect(result.bottomLine).toBeUndefined();
    expect(result.keyPoints).toBeUndefined();
    expect(result.staffCard).toBeUndefined();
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

describe("aiStaffMessageSchema", () => {
  it("validates and maps the staff message translation", () => {
    const parsed = aiStaffMessageSchema.safeParse(SAMPLE_AI_STAFF_MESSAGE);
    expect(parsed.success).toBe(true);
    if (!parsed.success) return;
    expect(toStaffMessageResult(parsed.data)).toEqual({
      languageCode: "ja-JP",
      languageName: "日语",
      localText: SAMPLE_AI_STAFF_MESSAGE.text,
    });
    expect(aiStaffMessageSchema.safeParse({ ...SAMPLE_AI_STAFF_MESSAGE, text: "  " }).success).toBe(false);
    expect(aiStaffMessageSchema.safeParse({ ...SAMPLE_AI_STAFF_MESSAGE, languageCode: "" }).success).toBe(false);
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
  it("validates analyze requests, accepts 1-4 images, and supports the legacy single image field", () => {
    const parsed = analyzeRequestSchema.safeParse(makeAnalyzeBody({ images: [VALID_JPEG_DATA_URL, VALID_PNG_DATA_URL] }));
    expect(parsed.success).toBe(true);
    if (parsed.success) expect(parsed.data.images).toEqual([VALID_JPEG_DATA_URL, VALID_PNG_DATA_URL]);

    const legacy = analyzeRequestSchema.safeParse({ image: VALID_JPEG_DATA_URL, context: makeContext() });
    expect(legacy.success).toBe(true);
    if (legacy.success) expect(legacy.data.images).toEqual([VALID_JPEG_DATA_URL]);

    expect(analyzeRequestSchema.safeParse({ image: "x" }).success).toBe(false);
    expect(analyzeRequestSchema.safeParse(makeAnalyzeBody({ images: [] })).success).toBe(false);
    expect(analyzeRequestSchema.safeParse(makeAnalyzeBody({ images: [123] })).success).toBe(false);
    expect(
      analyzeRequestSchema.safeParse(makeAnalyzeBody({ images: Array.from({ length: 5 }, () => VALID_JPEG_DATA_URL) }))
        .success,
    ).toBe(false);
  });

  it("validates follow-up requests including images and question length", () => {
    expect(followupRequestSchema.safeParse(makeFollowupBody()).success).toBe(true);
    const multi = followupRequestSchema.safeParse(
      makeFollowupBody({ images: [VALID_JPEG_DATA_URL, VALID_PNG_DATA_URL] }),
    );
    expect(multi.success).toBe(true);
    if (multi.success) expect(multi.data.images).toHaveLength(2);
    expect(followupRequestSchema.safeParse(makeFollowupBody({ question: "  " })).success).toBe(false);
    expect(followupRequestSchema.safeParse(makeFollowupBody({ question: "问".repeat(301) })).success).toBe(false);
    expect(followupRequestSchema.safeParse(makeFollowupBody({ previousResult: { scene: "x" } })).success).toBe(false);
  });

  it("validates staff message requests", () => {
    expect(staffMessageRequestSchema.safeParse(makeStaffMessageBody()).success).toBe(true);
    expect(staffMessageRequestSchema.safeParse(makeStaffMessageBody({ message: "   " })).success).toBe(false);
    expect(staffMessageRequestSchema.safeParse(makeStaffMessageBody({ message: "问".repeat(301) })).success).toBe(false);
    expect(staffMessageRequestSchema.safeParse(makeStaffMessageBody({ previousResult: {} })).success).toBe(false);
  });
});
