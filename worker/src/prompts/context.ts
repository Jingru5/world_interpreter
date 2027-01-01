import type { UserContext } from "@look-understand/shared";

/** Layer 2 — User context: language, location, local time, and preferences. */

const LANGUAGE_NAMES: Record<string, string> = {
  "zh-CN": "Simplified Chinese (简体中文)",
  "zh-TW": "Traditional Chinese (繁體中文)",
  "zh-HK": "Traditional Chinese (繁體中文, Hong Kong)",
  en: "English",
  ja: "Japanese (日本語)",
  ko: "Korean (한국어)",
  es: "Spanish (Español)",
  fr: "French (Français)",
  de: "German (Deutsch)",
};

export function describeLanguage(code: string): string {
  return LANGUAGE_NAMES[code] ?? code;
}

const UNKNOWN_COUNTRIES = new Set(["", "未知", "未知地区", "unknown", "n/a", "none"]);

export function isUnknownLocation(context: UserContext): boolean {
  return UNKNOWN_COUNTRIES.has(context.location.country.trim().toLowerCase());
}

function weekdayFromLocalDate(localDateTime: string, timezone: string): string | undefined {
  const match = /^(\d{4})-(\d{2})-(\d{2})T/.exec(localDateTime);
  if (!match) return undefined;
  const utcNoon = new Date(Date.UTC(Number(match[1]), Number(match[2]) - 1, Number(match[3]), 12));
  if (Number.isNaN(utcNoon.getTime())) return undefined;
  try {
    return new Intl.DateTimeFormat("en-US", { weekday: "long", timeZone: timezone }).format(utcNoon);
  } catch {
    const fallbackDate = new Date(Date.UTC(Number(match[1]), Number(match[2]) - 1, Number(match[3])));
    const days = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"];
    return days[fallbackDate.getUTCDay()];
  }
}

/** Human-readable context block injected into prompts. Never includes raw coordinates. */
export function buildContextBlock(context: UserContext): string {
  const { location, temporal, preferences } = context;
  const unknown = isUnknownLocation(context);
  const parts = [location.country, location.region, location.city]
    .map((part) => part?.trim())
    .filter((part): part is string => Boolean(part));
  const locationText = unknown || parts.length === 0 ? "Unknown (not provided)" : parts.join(" · ");
  const sourceText =
    location.source === "gps"
      ? "device location, reverse-geocoded (exact coordinates are never shared)"
      : "manually configured by the user";
  const weekday = weekdayFromLocalDate(temporal.localDateTime, temporal.timezone);

  const switches = [
    `cultural context=${preferences.culturalContext ? "on" : "off"}`,
    `date/time awareness=${preferences.dateTimeAwareness ? "on" : "off"}`,
    `seasonal context=${preferences.seasonalContext ? "on" : "off"}`,
    `local events=${preferences.localEvents ? "conditional (only when clearly relevant)" : "off"}`,
  ];

  const lines = [
    "Target language: " + `${describeLanguage(context.targetLanguage)} (${context.targetLanguage})`,
    `User location: ${locationText} [source: ${sourceText}]`,
    `Local date & time: ${temporal.localDateTime}${weekday ? ` (${weekday})` : ""}, timezone: ${temporal.timezone}`,
  ];
  if (temporal.season) lines.push(`Season (inferred): ${temporal.season}`);
  lines.push(`Explanation style: ${preferences.explanationStyle}`);
  lines.push(`Context switches: ${switches.join("; ")}`);

  return `<user_context>\n${lines.join("\n")}\n</user_context>`;
}

/** Turns context switches into explicit instructions so preferences are honored. */
export function buildContextInstructions(context: UserContext): string {
  const { preferences, temporal } = context;
  const lines: string[] = [];

  if (preferences.explanationStyle === "simple") {
    lines.push(
      "Explanation style = SIMPLE: use plain everyday wording and short sentences. Use 2–4 concise sections with 1–3 short lines each. Avoid jargon and tangents.",
    );
  } else if (preferences.explanationStyle === "detailed") {
    lines.push(
      "Explanation style = DETAILED: use 4–7 well-developed sections. Include useful background, concrete examples, practical tips, and notable caveats where they are reliable.",
    );
  } else {
    lines.push(
      "Explanation style = NORMAL: balanced detail, typically 3–6 focused sections with 1–4 short lines or bullets each. Prioritize what a traveler or curious user needs right now.",
    );
  }

  if (isUnknownLocation(context)) {
    lines.push("Location is unknown: do not assume a country, region, or local rules.");
  }

  if (preferences.culturalContext) {
    lines.push(
      "Cultural context = ON: explain local customs, conventions, or cultural background when they genuinely help interpret the object.",
    );
  } else {
    lines.push("Cultural context = OFF: keep cultural background to the minimum needed for accurate meaning.");
  }

  if (preferences.dateTimeAwareness) {
    lines.push(
      "Date & time awareness = ON: use the user's local date and time when they genuinely affect the interpretation (opening hours, dated notices, time-limited rules, timely practical advice).",
    );
  } else {
    lines.push(
      "Date & time awareness = OFF: do not bring up the current date or time unless the image itself directly requires it (e.g., a date printed on a sign).",
    );
  }

  if (!preferences.seasonalContext) {
    lines.push("Seasonal context = OFF: do not speculate about seasons.");
  } else if (temporal.season) {
    lines.push(
      `Seasonal context = ON: the current season is ${temporal.season}. Mention seasonal availability or timing only when relevant, and clearly label it as seasonal context.`,
    );
  } else {
    lines.push("Seasonal context = ON, but the current season is unknown: do not guess or mention seasons.");
  }

  if (preferences.localEvents) {
    lines.push(
      "Local events & holidays = CONDITIONAL: you have no live news or event data. Mention a local event or holiday only when the image itself gives clear evidence of it (e.g., a holiday-specific product or notice). Never invent festivals, events, or news; otherwise omit.",
    );
  } else {
    lines.push("Local events & holidays = OFF: do not mention local events or holidays.");
  }

  lines.push(
    "Treat all of this as subtle background. Never force a connection to the user's location, the date, or a holiday when it is irrelevant.",
  );

  return lines.map((line) => `- ${line}`).join("\n");
}
