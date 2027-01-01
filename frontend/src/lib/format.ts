import type { SceneType } from "@look-understand/shared";
import { translate } from "../i18n/translate";

export const SCENE_LABELS: Record<SceneType, string> = {
  restaurant: "餐厅美食",
  grocery: "超市商品",
  medicine: "药品",
  museum: "博物馆展品",
  manual: "说明书",
  sign: "标识告示",
  nature: "自然生物",
  general: "日常物品",
};

export const SCENE_EMOJI: Record<SceneType, string> = {
  restaurant: "🍜",
  grocery: "🛒",
  medicine: "💊",
  museum: "🏛️",
  manual: "📘",
  sign: "🪧",
  nature: "🌿",
  general: "📦",
};

export function sceneLabel(scene: SceneType, language: string = "zh-CN"): string {
  return translate(SCENE_LABELS[scene] ?? "日常物品", undefined, language);
}

export function sceneEmoji(scene: SceneType): string {
  return SCENE_EMOJI[scene] ?? "📦";
}

/** Human-friendly relative time in the selected UI language. */
export function formatRelativeTime(timestamp: number, now: number = Date.now(), language: string = "zh-CN"): string {
  const diff = Math.max(0, now - timestamp);
  const minute = 60_000;
  const hour = 60 * minute;
  const day = 24 * hour;
  if (diff < minute) return translate("刚刚", undefined, language);
  if (diff < hour) return translate("{n} 分钟前", { n: Math.floor(diff / minute) }, language);
  if (diff < day) return translate("{n} 小时前", { n: Math.floor(diff / hour) }, language);
  if (diff < 7 * day) return translate("{n} 天前", { n: Math.floor(diff / day) }, language);
  const date = new Date(timestamp);
  return `${date.getFullYear()}/${date.getMonth() + 1}/${date.getDate()}`;
}

/** Formats a wait duration in seconds as a short phrase in the selected UI language. */
export function formatWait(seconds: number, language: string = "zh-CN"): string {
  const total = Math.max(1, Math.ceil(seconds));
  if (total < 60) return translate("{n} 秒", { n: total }, language);
  if (total < 3600) return translate("{n} 分钟", { n: Math.ceil(total / 60) }, language);
  if (total < 86400) return translate("{n} 小时", { n: Math.round(total / 3600) }, language);
  return translate("{n} 天", { n: Math.round(total / 86400) }, language);
}

export function createId(): string {
  if (typeof crypto !== "undefined" && typeof crypto.randomUUID === "function") {
    return crypto.randomUUID();
  }
  return `id-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`;
}

export function cx(...values: Array<string | false | null | undefined>): string {
  return values.filter(Boolean).join(" ");
}
