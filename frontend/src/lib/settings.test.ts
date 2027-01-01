import { describe, expect, it } from "vitest";
import { memoryStorage } from "../test/memoryStorage";
import {
  SETTINGS_STORAGE_KEY,
  createDefaultSettings,
  describeResolvedLocation,
  formatLocationLabel,
  loadSettings,
  resolveLocation,
  saveSettings,
  type Settings,
} from "./settings";

function withSettings(patch: Partial<Settings>): Settings {
  return { ...createDefaultSettings(), ...patch };
}

describe("settings persistence", () => {
  it("returns defaults for null storage, empty storage and corrupted data", () => {
    expect(loadSettings(null)).toEqual(createDefaultSettings());
    expect(loadSettings(memoryStorage())).toEqual(createDefaultSettings());
    expect(loadSettings(memoryStorage({ [SETTINGS_STORAGE_KEY]: "{not json" }))).toEqual(createDefaultSettings());
    expect(loadSettings(memoryStorage({ [SETTINGS_STORAGE_KEY]: "[]" }))).toEqual(createDefaultSettings());
  });

  it("has no saved API key, normal result font, auto-detect on and manual lock off by default", () => {
    const defaults = createDefaultSettings();
    expect(defaults.apiKey).toBe("");
    expect(defaults.targetLanguage).toBe("zh-CN");
    expect(defaults.responseFontSize).toBe("normal");
    expect(defaults.autoDetect).toBe(true);
    expect(defaults.manualLocked).toBe(false);
    expect(defaults.detectedLocation).toBeNull();
    expect(defaults.preferences).toEqual({
      explanationStyle: "normal",
      culturalContext: true,
      dateTimeAwareness: true,
      seasonalContext: true,
      localEvents: true,
    });
  });

  it("round-trips saved settings", () => {
    const storage = memoryStorage();
    const settings: Settings = {
      apiKey: "AIzaSyTestKey_0123456789abcdef",
      targetLanguage: "zh-CN",
      responseFontSize: "large",
      autoDetect: false,
      manualLocation: { country: "日本", region: "东京都", city: "新宿区" },
      manualLocked: true,
      detectedLocation: { country: "日本", countryCode: "JP", region: "东京都", city: "新宿区", detectedAt: 12345 },
      preferences: {
        explanationStyle: "detailed",
        culturalContext: false,
        dateTimeAwareness: true,
        seasonalContext: false,
        localEvents: false,
      },
    };
    saveSettings(settings, storage);
    expect(storage.getItem(SETTINGS_STORAGE_KEY)).toBeTruthy();
    expect(loadSettings(storage)).toEqual(settings);
  });

  it("sanitizes malformed fields instead of throwing", () => {
    const raw = JSON.stringify({
      targetLanguage: "  zh-CN  ",
      autoDetect: "yes",
      manualLocation: "Tokyo",
      manualLocked: 1,
      detectedLocation: { country: "", countryCode: "jp", region: 42, city: null, detectedAt: "soon" },
      preferences: { explanationStyle: "verbose", culturalContext: false, dateTimeAwareness: "no" },
    });
    const loaded = loadSettings(memoryStorage({ [SETTINGS_STORAGE_KEY]: raw }));
    expect(loaded.targetLanguage).toBe("zh-CN");
    expect(loaded.autoDetect).toBe(true); // non-boolean falls back to default
    expect(loaded.manualLocation).toEqual({ country: "", region: "", city: "" });
    expect(loaded.manualLocked).toBe(false);
    expect(loaded.detectedLocation).toEqual({
      country: "JP",
      countryCode: "JP",
      region: "",
      detectedAt: 0,
    });
    expect(loaded.preferences.explanationStyle).toBe("normal");
    expect(loaded.preferences.culturalContext).toBe(false);
    expect(loaded.preferences.dateTimeAwareness).toBe(true);
    expect(loaded.responseFontSize).toBe("normal");
  });

  it("keeps valid response font sizes and falls back to normal for unknown ones", () => {
    for (const size of ["normal", "large", "xlarge"] as const) {
      const loaded = loadSettings(
        memoryStorage({ [SETTINGS_STORAGE_KEY]: JSON.stringify({ responseFontSize: size }) }),
      );
      expect(loaded.responseFontSize).toBe(size);
    }
    for (const bad of ["huge", "LARGE", "", 42, null, { size: "large" }]) {
      const loaded = loadSettings(
        memoryStorage({ [SETTINGS_STORAGE_KEY]: JSON.stringify({ responseFontSize: bad, targetLanguage: "zh-CN" }) }),
      );
      expect(loaded.responseFontSize, String(bad)).toBe("normal");
      expect(loaded.targetLanguage).toBe("zh-CN");
    }
  });

  it("drops a detected location without country or country code", () => {
    const loaded = loadSettings(
      memoryStorage({ [SETTINGS_STORAGE_KEY]: JSON.stringify({ detectedLocation: { country: "  ", countryCode: "" } }) }),
    );
    expect(loaded.detectedLocation).toBeNull();
  });

  it("falls back to a default target language when blank", () => {
    const loaded = loadSettings(memoryStorage({ [SETTINGS_STORAGE_KEY]: JSON.stringify({ targetLanguage: "   " }) }));
    expect(loaded.targetLanguage).toBe("zh-CN");
  });

  it("trims a stored API key and drops malformed ones", () => {
    const valid = "AIzaSyTestKey_0123456789abcdef";
    const trimmed = loadSettings(
      memoryStorage({ [SETTINGS_STORAGE_KEY]: JSON.stringify({ apiKey: `  ${valid}  ` }) }),
    );
    expect(trimmed.apiKey).toBe(valid);

    const badValues: unknown[] = [
      "",
      "short",
      "has spaces 012345678901234567890",
      "bad$chars_012345678901234567890",
      "A".repeat(201),
      "AQ. has spaces 012345678901234567890",
      `AQ.${"A".repeat(198)}`,
      42,
      null,
      { key: valid },
    ];
    for (const bad of badValues) {
      const loaded = loadSettings(
        memoryStorage({ [SETTINGS_STORAGE_KEY]: JSON.stringify({ apiKey: bad, targetLanguage: "zh-CN" }) }),
      );
      expect(loaded.apiKey, String(bad)).toBe("");
      // Other valid settings survive even when the stored key is discarded.
      expect(loaded.targetLanguage).toBe("zh-CN");
    }
  });

  it("keeps new-format AQ. keys (containing a dot) across load and save", () => {
    const aqKey = "AQ.Ab8RN6FakeKey_0123456789abcdefghijklmnopqrstuvwxyz";
    const trimmed = loadSettings(
      memoryStorage({ [SETTINGS_STORAGE_KEY]: JSON.stringify({ apiKey: `  ${aqKey}  ` }) }),
    );
    expect(trimmed.apiKey).toBe(aqKey);

    const storage = memoryStorage();
    saveSettings({ ...createDefaultSettings(), apiKey: aqKey }, storage);
    expect(loadSettings(storage).apiKey).toBe(aqKey);
  });
});

describe("location resolution precedence", () => {
  const tokyo = { country: "日本", region: "东京都", city: "新宿区" };
  const sydneyDetected = {
    country: "澳大利亚",
    countryCode: "AU",
    region: "新南威尔士",
    city: "悉尼",
    detectedAt: 1000,
  };

  it("returns the unknown placeholder when nothing is set", () => {
    const resolved = resolveLocation(createDefaultSettings());
    expect(resolved.origin).toBe("unknown");
    expect(resolved.location).toEqual({ country: "未知", region: "", source: "manual" });
    expect(describeResolvedLocation(resolved)).toBe("未设置（暂不结合位置信息）");
    expect(describeResolvedLocation(resolved, "en")).toBe("Not set (location is not being used yet)");
  });

  it("describes resolved locations in English when requested", () => {
    const locked = resolveLocation(
      withSettings({ autoDetect: true, manualLocked: true, manualLocation: tokyo, detectedLocation: sydneyDetected }),
    );
    expect(describeResolvedLocation(locked, "en")).toBe("日本 · 东京都 · 新宿区 (Manual · locked)");
    const detected = resolveLocation(withSettings({ autoDetect: true, detectedLocation: sydneyDetected }));
    expect(describeResolvedLocation(detected, "en")).toBe("澳大利亚 · 新南威尔士 · 悉尼 (Auto-detected)");
  });

  it("prefers a locked manual location over everything else", () => {
    const resolved = resolveLocation(
      withSettings({
        autoDetect: true,
        manualLocked: true,
        manualLocation: tokyo,
        detectedLocation: sydneyDetected,
      }),
    );
    expect(resolved.origin).toBe("manual-locked");
    expect(resolved.location).toEqual({ ...tokyo, source: "manual" });
    expect(resolved.countryCode).toBeUndefined();
    expect(describeResolvedLocation(resolved)).toBe("日本 · 东京都 · 新宿区（手动 · 已锁定）");
  });

  it("ignores the manual lock when no manual country is filled in", () => {
    const resolved = resolveLocation(
      withSettings({ autoDetect: true, manualLocked: true, manualLocation: { country: " ", region: "东京都", city: "" }, detectedLocation: sydneyDetected }),
    );
    expect(resolved.origin).toBe("detected");
    expect(resolved.location.source).toBe("gps");
  });

  it("uses the detected location when auto-detect is on", () => {
    const resolved = resolveLocation(
      withSettings({ autoDetect: true, manualLocation: tokyo, detectedLocation: sydneyDetected }),
    );
    expect(resolved.origin).toBe("detected");
    expect(resolved.location).toEqual({
      country: "澳大利亚",
      region: "新南威尔士",
      city: "悉尼",
      source: "gps",
    });
    expect(resolved.countryCode).toBe("AU");
    expect(describeResolvedLocation(resolved)).toBe("澳大利亚 · 新南威尔士 · 悉尼（自动定位）");
  });

  it("falls back to manual location when auto-detect is off", () => {
    const resolved = resolveLocation(
      withSettings({ autoDetect: false, manualLocation: tokyo, detectedLocation: sydneyDetected }),
    );
    expect(resolved.origin).toBe("manual");
    expect(resolved.location).toEqual({ ...tokyo, source: "manual" });
    expect(describeResolvedLocation(resolved)).toBe("日本 · 东京都 · 新宿区（手动）");
  });

  it("uses the stale detected location when auto-detect is off and no manual location exists", () => {
    const resolved = resolveLocation(withSettings({ autoDetect: false, detectedLocation: sydneyDetected }));
    expect(resolved.origin).toBe("stale-detected");
    expect(describeResolvedLocation(resolved)).toBe("澳大利亚 · 新南威尔士 · 悉尼（上次定位）");
  });

  it("uses manual location when auto-detect is on but nothing was detected yet", () => {
    const resolved = resolveLocation(withSettings({ autoDetect: true, manualLocation: tokyo }));
    expect(resolved.origin).toBe("manual");
  });

  it("omits an empty city from the context location", () => {
    const resolved = resolveLocation(
      withSettings({ manualLocation: { country: "法国", region: "法兰西岛", city: "  " } }),
    );
    expect(resolved.location).toEqual({ country: "法国", region: "法兰西岛", source: "manual" });
    expect("city" in resolved.location).toBe(false);
  });
});

describe("formatLocationLabel", () => {
  it("joins non-empty parts with a middle dot", () => {
    expect(formatLocationLabel({ country: "日本", region: "东京都", city: "新宿区" })).toBe("日本 · 东京都 · 新宿区");
    expect(formatLocationLabel({ country: "日本", region: "", city: "东京" })).toBe("日本 · 东京");
    expect(formatLocationLabel({ country: "日本", region: "东京都" })).toBe("日本 · 东京都");
  });
});
