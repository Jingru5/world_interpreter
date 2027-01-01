import {
  DEFAULT_CONTEXT_PREFERENCES,
  DEFAULT_TARGET_LANGUAGE,
  type UserContext,
  type UserContextTemporal,
} from "@look-understand/shared";
import { resolveUiLanguage } from "../i18n/translate";
import { resolveLocation, type ResolvedLocation, type Settings } from "./settings";

export type SeasonName = "春季" | "夏季" | "秋季" | "冬季";

const SEASON_NAMES_EN: Record<SeasonName, string> = {
  春季: "Spring",
  夏季: "Summer",
  秋季: "Autumn",
  冬季: "Winter",
};

const SOUTHERN_COUNTRY_CODES = new Set([
  "AU", "NZ", "AR", "CL", "BR", "ZA", "PE", "UY", "PY", "BO", "EC", "GY", "SR",
  "ZM", "ZW", "MZ", "NA", "BW", "MG", "AO", "TZ", "MW", "LS", "SZ", "KM", "MU", "SC",
  "PG", "FJ", "WS", "TO", "VU", "SB", "NC", "PF", "RE", "YT", "TF", "AQ", "FK", "GS", "BV", "HM",
]);

const SOUTHERN_COUNTRY_NAMES_ZH = [
  "澳大利亚", "新西兰", "阿根廷", "智利", "巴西", "南非", "秘鲁", "乌拉圭", "巴拉圭",
  "玻利维亚", "厄瓜多尔", "圭亚那", "苏里南", "赞比亚", "津巴布韦", "莫桑比克", "纳米比亚",
  "博茨瓦纳", "马达加斯加", "安哥拉", "坦桑尼亚", "马拉维", "莱索托", "斯威士兰", "科摩罗",
  "毛里求斯", "塞舌尔", "巴布亚新几内亚", "斐济", "萨摩亚", "汤加", "瓦努阿图", "所罗门群岛",
  "新喀里多尼亚", "法属波利尼西亚", "留尼汪", "马约特", "南极洲", "福克兰群岛",
];

const SOUTHERN_COUNTRY_NAMES_EN = [
  "australia", "new zealand", "argentina", "chile", "brazil", "south africa", "peru", "uruguay",
  "paraguay", "bolivia", "ecuador", "guyana", "suriname", "zambia", "zimbabwe", "mozambique",
  "namibia", "botswana", "madagascar", "angola", "tanzania", "malawi", "lesotho", "eswatini",
  "swaziland", "comoros", "mauritius", "seychelles", "papua new guinea", "fiji", "samoa", "tonga",
  "vanuatu", "solomon islands", "new caledonia", "french polynesia", "reunion", "réunion",
  "mayotte", "antarctica", "falkland islands",
];

const SOUTHERN_ZH_SET = new Set(SOUTHERN_COUNTRY_NAMES_ZH);
const SOUTHERN_EN_SET = new Set(SOUTHERN_COUNTRY_NAMES_EN);

const UNKNOWN_COUNTRY_VALUES = new Set(["", "未知", "未知地区", "unknown", "n/a", "none", "-"]);

export function isKnownCountry(country: string | undefined | null, countryCode?: string | null): boolean {
  if (countryCode && countryCode.trim().length >= 2) return true;
  const normalized = (country ?? "").trim().toLowerCase();
  return normalized.length > 0 && !UNKNOWN_COUNTRY_VALUES.has(normalized);
}

export function isSouthernHemisphere(country?: string | null, countryCode?: string | null): boolean {
  const code = (countryCode ?? "").trim().toUpperCase();
  if (code && SOUTHERN_COUNTRY_CODES.has(code)) return true;
  const raw = (country ?? "").trim();
  if (!raw) return false;
  if (SOUTHERN_ZH_SET.has(raw)) return true;
  if (SOUTHERN_EN_SET.has(raw.toLowerCase())) return true;
  if (/^[A-Za-z]{2}$/.test(raw) && SOUTHERN_COUNTRY_CODES.has(raw.toUpperCase())) return true;
  return false;
}

/**
 * Infers the season from the local date and the resolved country.
 * Returns undefined when the location is unknown (the prompt then tells the model not to guess).
 */
export function getSeason(
  date: Date,
  place: { country?: string | null; countryCode?: string | null },
): SeasonName | undefined {
  if (!isKnownCountry(place.country, place.countryCode)) return undefined;
  const month = date.getMonth();
  let season: SeasonName;
  if (month === 11 || month <= 1) season = "冬季";
  else if (month <= 4) season = "春季";
  else if (month <= 7) season = "夏季";
  else season = "秋季";

  if (!isSouthernHemisphere(place.country, place.countryCode)) return season;
  // Flip the season in the southern hemisphere.
  if (season === "冬季") return "夏季";
  if (season === "夏季") return "冬季";
  if (season === "春季") return "秋季";
  return "春季";
}

function pad2(value: number): string {
  return String(value).padStart(2, "0");
}

/** Local date/time as ISO-8601 with the device's UTC offset, e.g. 2027-01-01T20:15:00+09:00. */
export function formatLocalDateTime(date: Date): string {
  const offsetMinutes = -date.getTimezoneOffset();
  const sign = offsetMinutes >= 0 ? "+" : "-";
  const absolute = Math.abs(offsetMinutes);
  const datePart = `${date.getFullYear()}-${pad2(date.getMonth() + 1)}-${pad2(date.getDate())}`;
  const timePart = `${pad2(date.getHours())}:${pad2(date.getMinutes())}:${pad2(date.getSeconds())}`;
  return `${datePart}T${timePart}${sign}${pad2(Math.floor(absolute / 60))}:${pad2(absolute % 60)}`;
}

export function getLocalTimeZone(): string {
  try {
    const zone = Intl.DateTimeFormat().resolvedOptions().timeZone;
    if (zone) return zone;
  } catch {
    // ignore
  }
  return "UTC";
}

/** Builds the temporal context from the device clock (never a hard-coded date). */
export function buildTemporal(
  now: Date,
  resolved: ResolvedLocation,
  timeZone?: string,
  language: string = "zh-CN",
): UserContextTemporal {
  const temporal: UserContextTemporal = {
    localDateTime: formatLocalDateTime(now),
    timezone: timeZone || getLocalTimeZone(),
  };
  const season = getSeason(now, {
    country: resolved.origin === "unknown" ? "" : resolved.location.country,
    countryCode: resolved.countryCode,
  });
  if (season) temporal.season = resolveUiLanguage(language) === "en" ? SEASON_NAMES_EN[season] : season;
  return temporal;
}

export interface BuildUserContextInput {
  settings: Settings;
  now?: Date;
  timeZone?: string;
}

/**
 * Context Builder: turns local settings + device clock into the UserContext sent to the API.
 * The shape contains no raw coordinates (only country/region/city names).
 */
export function buildUserContext(input: BuildUserContextInput): UserContext {
  const { settings, now = new Date(), timeZone } = input;
  const resolved = resolveLocation(settings);
  const targetLanguage = settings.targetLanguage.trim() || DEFAULT_TARGET_LANGUAGE;
  const language = resolveUiLanguage(targetLanguage);
  const location =
    language === "en" && resolved.origin === "unknown"
      ? { country: "Unknown", region: "", source: "manual" as const }
      : resolved.location;
  return {
    targetLanguage,
    location,
    temporal: buildTemporal(now, resolved, timeZone, language),
    preferences: { ...DEFAULT_CONTEXT_PREFERENCES, ...settings.preferences },
  };
}
