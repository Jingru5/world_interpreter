import { SCENE_TYPES } from "@look-understand/shared";
import { describe, expect, it } from "vitest";
import {
  SCENE_EMOJI,
  SCENE_LABELS,
  createId,
  cx,
  formatRelativeTime,
  formatWait,
  sceneEmoji,
  sceneLabel,
} from "./format";

describe("scene labels", () => {
  it("has a Chinese label and emoji for every scene type", () => {
    for (const scene of SCENE_TYPES) {
      expect(sceneLabel(scene).length).toBeGreaterThan(0);
      expect(sceneEmoji(scene).length).toBeGreaterThan(0);
      expect(SCENE_LABELS[scene]).toBe(sceneLabel(scene));
      expect(SCENE_EMOJI[scene]).toBe(sceneEmoji(scene));
    }
    expect(sceneLabel("medicine")).toBe("药品");
    expect(sceneLabel("restaurant")).toBe("餐厅美食");
    expect(sceneLabel("museum")).toBe("博物馆展品");
  });

  it("returns English labels when requested", () => {
    expect(sceneLabel("medicine", "en")).toBe("Medicine");
    expect(sceneLabel("restaurant", "en")).toBe("Restaurant & food");
    expect(sceneLabel("museum", "en")).toBe("Museum exhibits");
  });
});

describe("formatRelativeTime", () => {
  const now = new Date(2027, 0, 20, 12, 0, 0).getTime();
  const minute = 60_000;

  it("formats recent timestamps in Chinese", () => {
    expect(formatRelativeTime(now - 10_000, now)).toBe("刚刚");
    expect(formatRelativeTime(now - 5 * minute, now)).toBe("5 分钟前");
    expect(formatRelativeTime(now - 3 * 60 * minute, now)).toBe("3 小时前");
    expect(formatRelativeTime(now - 2 * 24 * 60 * minute, now)).toBe("2 天前");
  });

  it("clamps future timestamps to 刚刚", () => {
    expect(formatRelativeTime(now + 60_000, now)).toBe("刚刚");
  });

  it("shows a date for entries older than a week", () => {
    const old = new Date(2026, 11, 25, 8, 0, 0).getTime();
    expect(formatRelativeTime(old, now)).toBe("2026/12/25");
  });

  it("formats recent timestamps in English when requested", () => {
    expect(formatRelativeTime(now - 10_000, now, "en")).toBe("Just now");
    expect(formatRelativeTime(now - 5 * minute, now, "en")).toBe("5 min ago");
    expect(formatRelativeTime(now - 3 * 60 * minute, now, "en")).toBe("3 h ago");
    expect(formatRelativeTime(now - 2 * 24 * 60 * minute, now, "en")).toBe("2 d ago");
  });
});

describe("formatWait", () => {
  it("formats seconds, minutes, hours and days", () => {
    expect(formatWait(0.4)).toBe("1 秒");
    expect(formatWait(30)).toBe("30 秒");
    expect(formatWait(90)).toBe("2 分钟");
    expect(formatWait(3600)).toBe("1 小时");
    expect(formatWait(5400)).toBe("2 小时");
    expect(formatWait(86_400)).toBe("1 天");
    expect(formatWait(200_000)).toBe("2 天");
  });

  it("formats waits in English when requested", () => {
    expect(formatWait(30, "en")).toBe("30 s");
    expect(formatWait(90, "en")).toBe("2 min");
    expect(formatWait(3600, "en")).toBe("1 h");
    expect(formatWait(86_400, "en")).toBe("1 d");
  });
});

describe("createId and cx", () => {
  it("creates unique ids", () => {
    const ids = new Set(Array.from({ length: 20 }, () => createId()));
    expect(ids.size).toBe(20);
    for (const id of ids) expect(id.length).toBeGreaterThan(4);
  });

  it("joins truthy class names", () => {
    expect(cx("a", false, undefined, "b", null, "")).toBe("a b");
  });
});
