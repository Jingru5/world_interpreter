import { describe, expect, it } from "vitest";
import {
  DEFAULT_GEMINI_BASE_URL,
  DEFAULT_GEMINI_FALLBACK_MODELS,
  DEFAULT_GEMINI_MODEL,
  isOriginAllowed,
  loadConfig,
} from "../src/config";
import { makeEnv } from "./helpers";

describe("loadConfig", () => {
  it("uses documented defaults when env vars are absent", () => {
    const config = loadConfig({});
    expect(config.geminiModel).toBe(DEFAULT_GEMINI_MODEL);
    expect(config.geminiFallbackModels).toEqual([...DEFAULT_GEMINI_FALLBACK_MODELS]);
    expect(config.geminiFallbackModels).toEqual([
      "gemini-3.6-flash",
      "gemini-3.5-flash-lite",
      "gemini-3.1-flash-lite",
    ]);
    expect(config.geminiThinkingLevel).toBe("medium");
    expect(config.geminiApiBaseUrl).toBe(DEFAULT_GEMINI_BASE_URL);
    expect(config.clientRateLimitPerMinute).toBe(8);
    expect(config.maxImageBytes).toBe(3_000_000);
    expect(config.requestTimeoutMs).toBe(90_000);
    expect(config.allowedOrigins).toEqual(["http://localhost:5173", "http://localhost:4173"]);
    expect(config).not.toHaveProperty("geminiApiKey");
    expect(config).not.toHaveProperty("providerConfigured");
    expect(config).not.toHaveProperty("dailyRequestLimit");
    expect(config).not.toHaveProperty("globalRateLimitPerMinute");
  });

  it("respects env overrides", () => {
    const config = loadConfig(
      makeEnv({
        GEMINI_MODEL: "gemini-custom",
        GEMINI_FALLBACK_MODELS: "gemini-backup-a, gemini-backup-b",
        GEMINI_THINKING_LEVEL: "high",
        GEMINI_API_BASE_URL: "https://proxy.example.com/",
        CLIENT_RATE_LIMIT_PER_MINUTE: "5",
        MAX_IMAGE_BYTES: "2000000",
        REQUEST_TIMEOUT_MS: "30000",
        ALLOWED_ORIGINS: "https://app.example.com, https://www.example.com/",
      }),
    );
    expect(config.geminiModel).toBe("gemini-custom");
    expect(config.geminiFallbackModels).toEqual(["gemini-backup-a", "gemini-backup-b"]);
    expect(config.geminiThinkingLevel).toBe("high");
    expect(config.geminiApiBaseUrl).toBe("https://proxy.example.com");
    expect(config.clientRateLimitPerMinute).toBe(5);
    expect(config.maxImageBytes).toBe(2_000_000);
    expect(config.requestTimeoutMs).toBe(30_000);
    expect(config.allowedOrigins).toEqual(["https://app.example.com", "https://www.example.com"]);
  });

  it("clamps and falls back for invalid numbers", () => {
    const config = loadConfig({
      CLIENT_RATE_LIMIT_PER_MINUTE: "99999",
      MAX_IMAGE_BYTES: "-5",
      REQUEST_TIMEOUT_MS: "9999999",
    });
    expect(config.clientRateLimitPerMinute).toBe(600);
    expect(config.maxImageBytes).toBe(50_000);
    expect(config.requestTimeoutMs).toBe(110_000);

    const fallback = loadConfig({ CLIENT_RATE_LIMIT_PER_MINUTE: "not-a-number" });
    expect(fallback.clientRateLimitPerMinute).toBe(8);

    const clampedLow = loadConfig({ CLIENT_RATE_LIMIT_PER_MINUTE: "0" });
    expect(clampedLow.clientRateLimitPerMinute).toBe(1);
  });

  it("parses fallback model lists and disables them when configured off", () => {
    expect(loadConfig({ GEMINI_FALLBACK_MODELS: "" }).geminiFallbackModels).toEqual([]);
    expect(loadConfig({ GEMINI_FALLBACK_MODELS: "off" }).geminiFallbackModels).toEqual([]);
    expect(loadConfig({ GEMINI_FALLBACK_MODELS: "NONE" }).geminiFallbackModels).toEqual([]);
    expect(loadConfig({ GEMINI_FALLBACK_MODELS: "false" }).geminiFallbackModels).toEqual([]);
    expect(
      loadConfig({
        GEMINI_MODEL: "gemini-primary",
        GEMINI_FALLBACK_MODELS: " gemini-a, ,gemini-primary,gemini-b,gemini-a,off,gemini-c ",
      }).geminiFallbackModels,
    ).toEqual(["gemini-a", "gemini-b", "gemini-c"]);
    expect(
      loadConfig({
        GEMINI_MODEL: "gemini-primary",
        GEMINI_FALLBACK_MODELS: Array.from({ length: 12 }, (_, index) => `gemini-${index}`).join(","),
      }).geminiFallbackModels,
    ).toHaveLength(8);
    // Primary already equals the first default fallback model: skip it and keep the rest.
    expect(loadConfig({ GEMINI_MODEL: "gemini-3.6-flash" }).geminiFallbackModels).toEqual([
      "gemini-3.5-flash-lite",
      "gemini-3.1-flash-lite",
    ]);
  });

  it("supports the legacy single fallback variable when the list variable is absent", () => {
    expect(loadConfig({ GEMINI_FALLBACK_MODEL: "gemini-backup" }).geminiFallbackModels).toEqual([
      "gemini-backup",
    ]);
    expect(loadConfig({ GEMINI_FALLBACK_MODEL: "" }).geminiFallbackModels).toEqual([]);
    expect(loadConfig({ GEMINI_FALLBACK_MODEL: "off" }).geminiFallbackModels).toEqual([]);
    expect(
      loadConfig({
        GEMINI_FALLBACK_MODELS: "gemini-new",
        GEMINI_FALLBACK_MODEL: "gemini-old",
      }).geminiFallbackModels,
    ).toEqual(["gemini-new"]);
  });

  it("parses thinking level aliases", () => {
    expect(loadConfig({ GEMINI_THINKING_LEVEL: "off" }).geminiThinkingLevel).toBe("");
    expect(loadConfig({ GEMINI_THINKING_LEVEL: "none" }).geminiThinkingLevel).toBe("");
    expect(loadConfig({ GEMINI_THINKING_LEVEL: "HIGH" }).geminiThinkingLevel).toBe("high");
    expect(loadConfig({ GEMINI_THINKING_LEVEL: "medium" }).geminiThinkingLevel).toBe("medium");
    expect(loadConfig({ GEMINI_THINKING_LEVEL: "extreme" }).geminiThinkingLevel).toBe("medium");
  });
});

describe("isOriginAllowed", () => {
  it("matches exact origins ignoring trailing slashes and supports wildcard", () => {
    const allowed = ["https://app.example.com", "http://localhost:5173"];
    expect(isOriginAllowed("https://app.example.com", allowed)).toBe(true);
    expect(isOriginAllowed("https://app.example.com/", allowed)).toBe(true);
    expect(isOriginAllowed("https://evil.example.com", allowed)).toBe(false);
    expect(isOriginAllowed("http://localhost:5174", allowed)).toBe(false);
    expect(isOriginAllowed("https://anything.example", ["*"])).toBe(true);
  });
});
