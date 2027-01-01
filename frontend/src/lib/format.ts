import type { SceneType } from "@look-understand/shared";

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

export function sceneLabel(scene: SceneType): string {
  return SCENE_LABELS[scene] ?? "日常物品";
}

export function sceneEmoji(scene: SceneType): string {
  return SCENE_EMOJI[scene] ?? "📦";
}

/** Human-friendly relative time in Simplified Chinese. */
export function formatRelativeTime(timestamp: number, now: number = Date.now()): string {
  const diff = Math.max(0, now - timestamp);
  const minute = 60_000;
  const hour = 60 * minute;
  const day = 24 * hour;
  if (diff < minute) return "刚刚";
  if (diff < hour) return `${Math.floor(diff / minute)} 分钟前`;
  if (diff < day) return `${Math.floor(diff / hour)} 小时前`;
  if (diff < 7 * day) return `${Math.floor(diff / day)} 天前`;
  const date = new Date(timestamp);
  return `${date.getFullYear()}/${date.getMonth() + 1}/${date.getDate()}`;
}

/** Formats a wait duration in seconds as a short Chinese phrase. */
export function formatWait(seconds: number): string {
  const total = Math.max(1, Math.ceil(seconds));
  if (total < 60) return `${total} 秒`;
  if (total < 3600) return `${Math.ceil(total / 60)} 分钟`;
  if (total < 86400) return `${Math.round(total / 3600)} 小时`;
  return `${Math.round(total / 86400)} 天`;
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
