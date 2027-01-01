import { DEFAULT_CONTEXT_PREFERENCES, type AnalysisResult, type UserContext } from "@look-understand/shared";
import type { HistoryEntry } from "../lib/history";

export function makeAnalysisResult(overrides: Partial<AnalysisResult> = {}): AnalysisResult {
  return {
    scene: "restaurant",
    sceneConfidence: 0.92,
    evidenceLevel: "high",
    detectedObjects: ["拉面", "菜单"],
    title: "日式豚骨拉面",
    subtitle: "一碗浓郁的猪骨汤拉面",
    originalText: "豚骨ラーメン",
    translation: "豚骨拉面",
    bottomLine: "这是一碗猪骨汤拉面，汤底浓郁，建议趁热吃。",
    keyPoints: ["汤底由猪骨熬制，含猪肉成分。", "趁热先喝汤，可按喜好加面。"],
    summary: "这是一碗日式豚骨拉面，汤底由猪骨长时间熬制。",
    sections: [
      { heading: "这是什么", content: "日式豚骨拉面，常见于日本拉面店。" },
      { heading: "怎么吃", content: "趁热食用，可按喜好加面。" },
    ],
    warnings: ["含有猪肉成分，请确认饮食禁忌。"],
    followUpSuggestions: ["汤底是怎么做的？", "含有哪些过敏原？"],
    staffCard: {
      languageCode: "ja-JP",
      languageName: "日语",
      greeting: "すみません、翻訳アプリを使っています。少しお手伝いいただけますか？",
      greetingTranslation: "不好意思，我正在使用翻译应用。能请您帮个忙吗？",
      phrases: [
        { label: "问是否含猪肉", text: "この料理に豚肉は入っていますか？", translation: "这道菜里有猪肉吗？" },
        { label: "问推荐菜", text: "おすすめのメニューは何ですか？", translation: "您推荐哪道菜？" },
      ],
    },
    language: "zh-CN",
    ...overrides,
  };
}

export function makeEntry(overrides: Partial<HistoryEntry> = {}): HistoryEntry {
  const result = overrides.result ?? makeAnalysisResult();
  return {
    id: "entry-1",
    createdAt: 1_700_000_000_000,
    title: result.title,
    scene: result.scene,
    result,
    imageDataUrl: "data:image/jpeg;base64,/9j/4AAQSkZJRg==",
    thumbnailDataUrl: "data:image/jpeg;base64,/9j/4AAQSkZJRg==",
    ...overrides,
  };
}

export function makeContext(overrides: Partial<UserContext> = {}): UserContext {
  return {
    targetLanguage: "zh-CN",
    location: { country: "日本", region: "东京都", city: "新宿区", source: "gps" },
    temporal: { localDateTime: "2027-01-01T12:00:00+09:00", timezone: "Asia/Tokyo", season: "冬季" },
    preferences: { ...DEFAULT_CONTEXT_PREFERENCES },
    ...overrides,
  };
}
