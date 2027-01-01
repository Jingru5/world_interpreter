import { describe, expect, it } from "vitest";
import {
  buildTemporal,
  buildUserContext,
  formatLocalDateTime,
  getLocalTimeZone,
  getSeason,
  isKnownCountry,
  isSouthernHemisphere,
} from "./context";
import { createDefaultSettings, type Settings } from "./settings";

function settingsWith(patch: Partial<Settings>): Settings {
  return { ...createDefaultSettings(), ...patch };
}

/** Local-time Date for a given month (0-based) so tests are timezone-independent. */
function localDate(year: number, monthIndex: number, day = 15, hour = 12): Date {
  return new Date(year, monthIndex, day, hour, 30, 0);
}

describe("country and hemisphere helpers", () => {
  it("recognizes known vs unknown countries", () => {
    expect(isKnownCountry("日本")).toBe(true);
    expect(isKnownCountry("未知")).toBe(false);
    expect(isKnownCountry("")).toBe(false);
    expect(isKnownCountry(undefined)).toBe(false);
    expect(isKnownCountry("unknown")).toBe(false);
    expect(isKnownCountry("未知", "JP")).toBe(true);
    expect(isKnownCountry("", "AU")).toBe(true);
  });

  it("detects southern hemisphere countries by code, Chinese name or English name", () => {
    expect(isSouthernHemisphere("澳大利亚")).toBe(true);
    expect(isSouthernHemisphere(undefined, "AU")).toBe(true);
    expect(isSouthernHemisphere("au")).toBe(true);
    expect(isSouthernHemisphere("australia")).toBe(true);
    expect(isSouthernHemisphere("New Zealand")).toBe(true);
    expect(isSouthernHemisphere("巴西")).toBe(true);
    expect(isSouthernHemisphere("日本")).toBe(false);
    expect(isSouthernHemisphere("日本", "JP")).toBe(false);
    expect(isSouthernHemisphere("美国", "US")).toBe(false);
    expect(isSouthernHemisphere("")).toBe(false);
  });
});

describe("getSeason", () => {
  const tokyo = { country: "日本", countryCode: "JP" };
  const sydney = { country: "澳大利亚", countryCode: "AU" };

  it("maps northern-hemisphere months to seasons", () => {
    expect(getSeason(localDate(2027, 0), tokyo)).toBe("冬季");
    expect(getSeason(localDate(2027, 1), tokyo)).toBe("冬季");
    expect(getSeason(localDate(2027, 2), tokyo)).toBe("春季");
    expect(getSeason(localDate(2027, 4), tokyo)).toBe("春季");
    expect(getSeason(localDate(2027, 5), tokyo)).toBe("夏季");
    expect(getSeason(localDate(2027, 7), tokyo)).toBe("夏季");
    expect(getSeason(localDate(2027, 8), tokyo)).toBe("秋季");
    expect(getSeason(localDate(2027, 10), tokyo)).toBe("秋季");
    expect(getSeason(localDate(2027, 11), tokyo)).toBe("冬季");
  });

  it("flips seasons in the southern hemisphere", () => {
    expect(getSeason(localDate(2027, 0), sydney)).toBe("夏季");
    expect(getSeason(localDate(2027, 3), sydney)).toBe("秋季");
    expect(getSeason(localDate(2027, 6), sydney)).toBe("冬季");
    expect(getSeason(localDate(2027, 9), sydney)).toBe("春季");
  });

  it("returns undefined when the country is unknown", () => {
    expect(getSeason(localDate(2027, 0), { country: "", countryCode: "" })).toBeUndefined();
    expect(getSeason(localDate(2027, 0), { country: "未知" })).toBeUndefined();
  });
});

describe("formatLocalDateTime", () => {
  it("formats local time with the device UTC offset", () => {
    const date = new Date(2027, 0, 1, 20, 5, 9);
    const formatted = formatLocalDateTime(date);
    expect(formatted).toMatch(/^2027-01-01T20:05:09[+-]\d{2}:\d{2}$/);
    // Parsing the string with its offset must yield the same instant (to the second).
    expect(Date.parse(formatted)).toBe(Math.floor(date.getTime() / 1000) * 1000);
  });

  it("pads single-digit components", () => {
    const date = new Date(2027, 2, 3, 4, 5, 6);
    expect(formatLocalDateTime(date)).toMatch(/^2027-03-03T04:05:06[+-]\d{2}:\d{2}$/);
  });
});

describe("getLocalTimeZone", () => {
  it("returns a non-empty IANA timezone", () => {
    const zone = getLocalTimeZone();
    expect(typeof zone).toBe("string");
    expect(zone.length).toBeGreaterThan(0);
  });
});

describe("buildTemporal", () => {
  const unknownLocation = { location: { country: "未知", region: "", source: "manual" as const }, origin: "unknown" as const };

  it("adds a season for a known location", () => {
    const now = localDate(2027, 6);
    const temporal = buildTemporal(
      now,
      { location: { country: "日本", region: "东京都", source: "gps" }, origin: "detected", countryCode: "JP" },
      "Asia/Tokyo",
    );
    expect(temporal.timezone).toBe("Asia/Tokyo");
    expect(temporal.season).toBe("夏季");
    expect(temporal.localDateTime).toBe(formatLocalDateTime(now));
  });

  it("uses the southern hemisphere when the resolved location is southern", () => {
    const temporal = buildTemporal(
      localDate(2027, 6),
      { location: { country: "澳大利亚", region: "", source: "gps" }, origin: "detected", countryCode: "AU" },
      "Australia/Sydney",
    );
    expect(temporal.season).toBe("冬季");
  });

  it("omits the season when the location is unknown", () => {
    const temporal = buildTemporal(localDate(2027, 6), unknownLocation);
    expect(temporal.season).toBeUndefined();
    expect("season" in temporal).toBe(false);
    expect(temporal.timezone.length).toBeGreaterThan(0);
  });
});

describe("buildUserContext", () => {
  it("assembles target language, location, temporal info and preferences", () => {
    const settings = settingsWith({
      autoDetect: true,
      detectedLocation: {
        country: "日本",
        countryCode: "JP",
        region: "东京都",
        city: "新宿区",
        detectedAt: 1_700_000_000_000,
      },
      preferences: {
        explanationStyle: "detailed",
        culturalContext: true,
        dateTimeAwareness: false,
        seasonalContext: true,
        localEvents: false,
      },
    });
    const now = localDate(2027, 0);
    const context = buildUserContext({ settings, now, timeZone: "Asia/Tokyo" });

    expect(context.targetLanguage).toBe("zh-CN");
    expect(context.location).toEqual({
      country: "日本",
      region: "东京都",
      city: "新宿区",
      source: "gps",
    });
    expect(context.temporal.timezone).toBe("Asia/Tokyo");
    expect(context.temporal.season).toBe("冬季");
    expect(context.temporal.localDateTime).toBe(formatLocalDateTime(now));
    expect(context.preferences).toEqual({
      explanationStyle: "detailed",
      culturalContext: true,
      dateTimeAwareness: false,
      seasonalContext: true,
      localEvents: false,
    });
  });

  it("never includes raw coordinates or GPS fields", () => {
    const settings = settingsWith({
      detectedLocation: { country: "法国", countryCode: "FR", region: "法兰西岛", city: "巴黎", detectedAt: 1 },
    });
    const serialized = JSON.stringify(buildUserContext({ settings }));
    expect(serialized).not.toMatch(/latitude|longitude|coords|detectedAt/i);
  });

  it("uses the unknown location placeholder when nothing is configured", () => {
    const context = buildUserContext({ settings: createDefaultSettings(), now: localDate(2027, 0) });
    expect(context.location).toEqual({ country: "未知", region: "", source: "manual" });
    expect(context.temporal.season).toBeUndefined();
  });

  it("falls back to the default target language when blank and fills missing preferences", () => {
    const settings = settingsWith({ targetLanguage: "   " });
    settings.preferences = { explanationStyle: "simple" } as Settings["preferences"];
    const context = buildUserContext({ settings, now: localDate(2027, 0) });
    expect(context.targetLanguage).toBe("zh-CN");
    expect(context.preferences.explanationStyle).toBe("simple");
    expect(context.preferences.culturalContext).toBe(true);
  });

  it("uses the selected language for the season and unknown location placeholder", () => {
    const settings = settingsWith({
      targetLanguage: "en",
      detectedLocation: {
        country: "Japan",
        countryCode: "JP",
        region: "Tokyo",
        city: "Shinjuku",
        detectedAt: 1,
      },
    });
    const context = buildUserContext({ settings, now: localDate(2027, 6), timeZone: "Asia/Tokyo" });
    expect(context.targetLanguage).toBe("en");
    expect(context.temporal.season).toBe("Summer");

    const unknown = buildUserContext({ settings: settingsWith({ targetLanguage: "en" }), now: localDate(2027, 6) });
    expect(unknown.location).toEqual({ country: "Unknown", region: "", source: "manual" });
    expect(unknown.temporal.season).toBeUndefined();
  });
});
