import { API_KEY_HEADER, type AnalysisResult, type UserContext } from "@look-understand/shared";
import type { Env } from "../src/env";
import type { Logger } from "../src/utils/logger";

/** Format-valid legacy (`AIza...`) fake personal API key used by Worker tests. */
export const TEST_API_KEY = "AIzaSyTestKey_0123456789abcdef";
/** Format-valid new-style (`AQ.`) fake key: 53 chars like Google AI Studio's newer keys. */
export const TEST_AQ_API_KEY = "AQ.Ab8RN6FakeKey_0123456789abcdefghijklmnopqrstuvwxyz";
/** Format-invalid key (contains whitespace / unexpected characters). */
export const TEST_INVALID_API_KEY = "not a valid key $%";

export function apiKeyHeaders(extra: Record<string, string> = {}): Record<string, string> {
  return { [API_KEY_HEADER]: TEST_API_KEY, ...extra };
}

/** POST with a valid personal API key header by default. */
export function authPost(
  path: string,
  body: unknown,
  headers: Record<string, string> = {},
): Request {
  return postJsonRequest(path, body, apiKeyHeaders(headers));
}

/** GET with a valid personal API key header by default. */
export function authGet(path: string, headers: Record<string, string> = {}): Request {
  return new Request(`https://api.test${path}`, {
    method: "GET",
    headers: apiKeyHeaders(headers),
  });
}

function toBase64(bytes: number[]): string {
  let binary = "";
  for (const byte of bytes) binary += String.fromCharCode(byte);
  return btoa(binary);
}

function padBytes(head: number[], length = 256): number[] {
  const bytes = [...head];
  while (bytes.length < length) bytes.push(bytes.length % 251);
  return bytes;
}

export const VALID_JPEG_BASE64 = toBase64(padBytes([0xff, 0xd8, 0xff, 0xe0, 0x00, 0x10, 0x4a, 0x46]));
export const VALID_PNG_BASE64 = toBase64(
  padBytes([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0x00, 0x00, 0x00, 0x0d]),
);
export const VALID_WEBP_BASE64 = toBase64([
  ...Array.from("RIFF", (c) => c.charCodeAt(0)),
  0x24,
  0x00,
  0x00,
  0x00,
  ...Array.from("WEBP", (c) => c.charCodeAt(0)),
  ...padBytes([], 240),
]);

export const VALID_JPEG_DATA_URL = `data:image/jpeg;base64,${VALID_JPEG_BASE64}`;
export const VALID_PNG_DATA_URL = `data:image/png;base64,${VALID_PNG_BASE64}`;

/** Builds a valid-magic-byte JPEG data URL of an exact byte length (for size-limit tests). */
export function makeJpegDataUrlOfBytes(byteLength: number): string {
  return `data:image/jpeg;base64,${toBase64(padBytes([0xff, 0xd8, 0xff, 0xe0, 0x00, 0x10, 0x4a, 0x46], byteLength))}`;
}

export function makeContext(overrides: Partial<UserContext> = {}): UserContext {
  return {
    targetLanguage: "zh-CN",
    location: { country: "日本", region: "东京都", city: "新宿区", source: "gps" },
    temporal: {
      localDateTime: "2027-01-01T20:15:00+09:00",
      timezone: "Asia/Tokyo",
      season: "冬季",
    },
    preferences: {
      explanationStyle: "normal",
      culturalContext: true,
      dateTimeAwareness: true,
      seasonalContext: true,
      localEvents: true,
    },
    ...overrides,
  };
}

/** Raw AI-shaped analysis JSON (with nulls for optional fields, as Gemini structured output produces). */
export const SAMPLE_AI_ANALYSIS = {
  scene: "restaurant",
  sceneConfidence: 0.92,
  evidenceLevel: "high",
  detectedObjects: ["豚骨拉面", "菜单"],
  title: "豚骨拉面",
  subtitle: "豚骨ラーメン",
  originalText: "豚骨ラーメン\n餃子",
  translation: "豚骨拉面\n饺子",
  bottomLine: "这是一碗猪骨汤拉面，汤底浓郁，趁热吃最好。",
  keyPoints: ["汤底由猪骨熬制，含猪肉成分。", "趁热先喝汤再吃面。"],
  summary: "这是一碗日式豚骨拉面，汤底浓郁，面条偏细。",
  sections: [
    { heading: "菜品解读", content: "• 豚骨拉面：福冈博多风格，猪骨长时间熬煮。\n• 口味：咸鲜浓郁。" },
    { heading: "怎么吃", content: "趁热先喝汤，再吃面。" },
  ],
  warnings: null,
  followUpSuggestions: ["这道菜辣吗？", "里面有猪肉吗？"],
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
  unableToIdentify: false,
};

export const SAMPLE_AI_STAFF_MESSAGE = {
  languageCode: "ja-JP",
  languageName: "日语",
  text: "ピーナッツアレルギーがあります。この料理にピーナッツは入っていますか？",
};

export const SAMPLE_AI_FOLLOWUP = {
  answer: "这道豚骨拉面本身不辣，但有些店会额外提供辣味调料。",
  followUpSuggestions: ["汤底是怎么做的？"],
  warnings: null,
  language: "zh-CN",
};

export const SAMPLE_ANALYSIS_RESULT: AnalysisResult = {
  scene: "restaurant",
  sceneConfidence: 0.92,
  evidenceLevel: "high",
  detectedObjects: ["豚骨拉面"],
  title: "豚骨拉面",
  subtitle: "豚骨ラーメン",
  summary: "日式豚骨拉面。",
  sections: [{ heading: "菜品解读", content: "福冈博多风格。" }],
  language: "zh-CN",
};

export function geminiEnvelope(
  payload: unknown,
  options: {
    finishReason?: string;
    usage?: { prompt?: number; candidate?: number; total?: number };
    text?: string;
    extraParts?: Array<Record<string, unknown>>;
    promptBlockReason?: string;
  } = {},
): Record<string, unknown> {
  const parts = options.text !== undefined
    ? [{ text: options.text }]
    : [{ text: typeof payload === "string" ? payload : JSON.stringify(payload) }];
  if (options.extraParts) parts.unshift(...(options.extraParts as Array<{ text: string }>));
  const body: Record<string, unknown> = {
    candidates: [
      {
        content: { parts, role: "model" },
        finishReason: options.finishReason ?? "STOP",
      },
    ],
    usageMetadata: {
      promptTokenCount: options.usage?.prompt ?? 1200,
      candidatesTokenCount: options.usage?.candidate ?? 350,
      totalTokenCount: options.usage?.total ?? 1550,
    },
  };
  if (options.promptBlockReason) {
    body.promptFeedback = { blockReason: options.promptBlockReason };
  }
  return body;
}

export function jsonFetchResponse(body: unknown, status = 200, headers: Record<string, string> = {}): Response {
  return new Response(typeof body === "string" ? body : JSON.stringify(body), {
    status,
    headers: { "content-type": "application/json", ...headers },
  });
}

export function makeEnv(overrides: Partial<Env> = {}): Env {
  return {
    GEMINI_MODEL: "gemini-test-model",
    GEMINI_THINKING_LEVEL: "medium",
    ...overrides,
  };
}

export function createCollectingLogger(): {
  logger: Logger;
  events: Array<Record<string, unknown>>;
  text: () => string;
} {
  const events: Array<Record<string, unknown>> = [];
  return {
    events,
    logger: {
      info: (event) => events.push({ level: "info", ...event }),
      warn: (event) => events.push({ level: "warn", ...event }),
      error: (event) => events.push({ level: "error", ...event }),
    },
    text: () => JSON.stringify(events),
  };
}

export function postJsonRequest(
  path: string,
  body: unknown,
  headers: Record<string, string> = {},
): Request {
  return new Request(`https://api.test${path}`, {
    method: "POST",
    headers: { "content-type": "application/json", ...headers },
    body: typeof body === "string" ? body : JSON.stringify(body),
  });
}

export function makeAnalyzeBody(overrides: Record<string, unknown> = {}): Record<string, unknown> {
  return { images: [VALID_JPEG_DATA_URL], context: makeContext(), ...overrides };
}

export function makeFollowupBody(overrides: Record<string, unknown> = {}): Record<string, unknown> {
  return {
    images: [VALID_JPEG_DATA_URL],
    previousResult: SAMPLE_ANALYSIS_RESULT,
    question: "这道菜辣吗？",
    context: makeContext(),
    ...overrides,
  };
}

export function makeStaffMessageBody(overrides: Record<string, unknown> = {}): Record<string, unknown> {
  return {
    previousResult: SAMPLE_ANALYSIS_RESULT,
    message: "我对花生过敏，请确认这道菜不含花生。",
    context: makeContext(),
    ...overrides,
  };
}
