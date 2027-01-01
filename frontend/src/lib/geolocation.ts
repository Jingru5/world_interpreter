/** Device geolocation + free reverse geocoding (BigDataCloud client API, no key, CORS enabled). */

export interface GeoCoordinates {
  latitude: number;
  longitude: number;
}

export interface ReverseGeocodeResult {
  country: string;
  countryCode: string;
  region: string;
  city?: string;
}

export type LocationErrorCode = "UNSUPPORTED" | "DENIED" | "UNAVAILABLE" | "TIMEOUT" | "GEOCODE_FAILED";

const LOCATION_MESSAGES: Record<LocationErrorCode, string> = {
  UNSUPPORTED: "当前设备或浏览器不支持定位，请手动填写位置。",
  DENIED: "定位权限被拒绝。请在浏览器设置中允许位置访问，或手动填写位置。",
  UNAVAILABLE: "暂时无法获取位置信息，请稍后重试或手动填写位置。",
  TIMEOUT: "获取位置超时，请重试或手动填写位置。",
  GEOCODE_FAILED: "已获取位置，但无法解析所在城市，请稍后重试或手动填写位置。",
};

export class LocationError extends Error {
  readonly code: LocationErrorCode;
  constructor(code: LocationErrorCode, message: string = LOCATION_MESSAGES[code]) {
    super(message);
    this.name = "LocationError";
    this.code = code;
  }
}

/** Rounds coordinates (~1 km precision) before they leave the device; exact GPS coords are never stored or sent to AI. */
export function roundCoordinates(coords: GeoCoordinates): GeoCoordinates {
  return {
    latitude: Math.round(coords.latitude * 100) / 100,
    longitude: Math.round(coords.longitude * 100) / 100,
  };
}

export function requestGeolocation(
  geolocation: Geolocation | undefined = typeof navigator !== "undefined" ? navigator.geolocation : undefined,
): Promise<GeoCoordinates> {
  return new Promise((resolve, reject) => {
    if (!geolocation || typeof geolocation.getCurrentPosition !== "function") {
      reject(new LocationError("UNSUPPORTED"));
      return;
    }
    geolocation.getCurrentPosition(
      (position) => resolve({ latitude: position.coords.latitude, longitude: position.coords.longitude }),
      (error) => {
        if (error.code === 1) reject(new LocationError("DENIED"));
        else if (error.code === 3) reject(new LocationError("TIMEOUT"));
        else reject(new LocationError("UNAVAILABLE"));
      },
      { enableHighAccuracy: false, timeout: 12_000, maximumAge: 10 * 60_000 },
    );
  });
}

export interface ReverseGeocodeOptions {
  fetchImpl?: typeof fetch;
  signal?: AbortSignal;
  /** Preferred place-name language (defaults to Chinese). */
  language?: string;
}

interface BigDataCloudResponse {
  countryName?: string;
  countryCode?: string;
  principalSubdivision?: string;
  city?: string;
  locality?: string;
}

export async function reverseGeocode(
  coords: GeoCoordinates,
  options: ReverseGeocodeOptions = {},
): Promise<ReverseGeocodeResult> {
  const fetchImpl = options.fetchImpl ?? ((input, init) => globalThis.fetch(input, init));
  const { latitude, longitude } = roundCoordinates(coords);
  const localityLanguage = options.language?.toLowerCase().startsWith("en") ? "en" : "zh";
  const url = `https://api.bigdatacloud.net/data/reverse-geocode-client?latitude=${latitude}&longitude=${longitude}&localityLanguage=${localityLanguage}`;
  let data: BigDataCloudResponse;
  try {
    const response = await fetchImpl(url, { signal: options.signal });
    if (!response.ok) throw new Error(`Reverse geocoding failed with ${response.status}`);
    data = (await response.json()) as BigDataCloudResponse;
  } catch {
    throw new LocationError("GEOCODE_FAILED");
  }
  const countryCode = (data.countryCode ?? "").trim().toUpperCase();
  const country = (data.countryName ?? "").trim() || countryCode;
  if (!country) throw new LocationError("GEOCODE_FAILED");
  const region = (data.principalSubdivision ?? "").trim();
  const city = ((data.city ?? "").trim() || (data.locality ?? "").trim()) || undefined;
  const result: ReverseGeocodeResult = { country, countryCode, region };
  if (city) result.city = city;
  return result;
}

export interface DeviceLocationResult {
  /** Rounded coordinates; only used transiently for reverse geocoding. */
  coordinates: GeoCoordinates;
  place: ReverseGeocodeResult;
}

/** One-shot: ask for device position, then convert it to a coarse place name. */
export async function locateDevice(options: ReverseGeocodeOptions = {}): Promise<DeviceLocationResult> {
  const raw = await requestGeolocation();
  const coordinates = roundCoordinates(raw);
  const place = await reverseGeocode(coordinates, options);
  return { coordinates, place };
}

export async function getGeolocationPermission(
  permissions: Permissions | undefined = typeof navigator !== "undefined" ? navigator.permissions : undefined,
): Promise<PermissionState | "unsupported"> {
  if (!permissions || typeof permissions.query !== "function") return "unsupported";
  try {
    const status = await permissions.query({ name: "geolocation" as PermissionName });
    return status.state;
  } catch {
    return "unsupported";
  }
}
