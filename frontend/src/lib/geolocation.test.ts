import { afterEach, describe, expect, it, vi } from "vitest";
import {
  LocationError,
  getGeolocationPermission,
  locateDevice,
  requestGeolocation,
  reverseGeocode,
  roundCoordinates,
} from "./geolocation";

function fakeGeoResponse(data: unknown, status = 200): Response {
  return {
    ok: status >= 200 && status < 300,
    status,
    json: async () => data,
  } as unknown as Response;
}

describe("roundCoordinates", () => {
  it("rounds coordinates to two decimals (~1 km) so raw GPS never leaves the device", () => {
    expect(roundCoordinates({ latitude: 35.67619, longitude: 139.65031 })).toEqual({ latitude: 35.68, longitude: 139.65 });
    expect(roundCoordinates({ latitude: -33.8688, longitude: 151.2093 })).toEqual({ latitude: -33.87, longitude: 151.21 });
    expect(roundCoordinates({ latitude: 0, longitude: 0 })).toEqual({ latitude: 0, longitude: 0 });
  });
});

describe("requestGeolocation", () => {
  it("resolves coordinates from the browser geolocation API", async () => {
    const getCurrentPosition = vi.fn((success: PositionCallback) => {
      success({ coords: { latitude: 35.6762, longitude: 139.6503 } } as GeolocationPosition);
    });
    const coords = await requestGeolocation({ getCurrentPosition } as unknown as Geolocation);
    expect(coords).toEqual({ latitude: 35.6762, longitude: 139.6503 });
  });

  it("maps geolocation errors to LocationError codes", async () => {
    const makeGeo = (code: number) =>
      ({
        getCurrentPosition: (_success: PositionCallback, error?: PositionErrorCallback | null) => {
          error?.({ code } as GeolocationPositionError);
        },
      }) as unknown as Geolocation;

    await expect(requestGeolocation(makeGeo(1))).rejects.toMatchObject({ name: "LocationError", code: "DENIED" });
    await expect(requestGeolocation(makeGeo(2))).rejects.toMatchObject({ code: "UNAVAILABLE" });
    await expect(requestGeolocation(makeGeo(3))).rejects.toMatchObject({ code: "TIMEOUT" });
  });

  it("rejects with UNSUPPORTED when geolocation is unavailable", async () => {
    await expect(requestGeolocation(undefined)).rejects.toMatchObject({ code: "UNSUPPORTED" });
    await expect(requestGeolocation({} as Geolocation)).rejects.toMatchObject({ code: "UNSUPPORTED" });
  });
});

describe("reverseGeocode", () => {
  it("requests a Chinese place name using rounded coordinates", async () => {
    const fetchMock = vi.fn(async (_input: RequestInfo | URL) =>
      fakeGeoResponse({
        countryName: "日本",
        countryCode: "jp",
        principalSubdivision: "东京都",
        city: "新宿区",
        locality: "新宿",
      }),
    );
    const place = await reverseGeocode(
      { latitude: 35.67619, longitude: 139.65031 },
      { fetchImpl: fetchMock as unknown as typeof fetch },
    );
    const url = String(fetchMock.mock.calls[0]?.[0]);
    expect(url).toContain("https://api.bigdatacloud.net/data/reverse-geocode-client?");
    expect(url).toContain("latitude=35.68");
    expect(url).toContain("longitude=139.65");
    expect(url).toContain("localityLanguage=zh");
    expect(url).not.toContain("35.67619");
    expect(place).toEqual({ country: "日本", countryCode: "JP", region: "东京都", city: "新宿区" });
  });

  it("requests English place names when the UI language is English", async () => {
    const fetchMock = vi.fn(async (_input: RequestInfo | URL) =>
      fakeGeoResponse({
        countryName: "Japan",
        countryCode: "JP",
        principalSubdivision: "Tokyo",
        city: "Shinjuku",
        locality: "Shinjuku",
      }),
    );
    await reverseGeocode(
      { latitude: 35.67619, longitude: 139.65031 },
      { fetchImpl: fetchMock as unknown as typeof fetch, language: "en" },
    );
    const url = String(fetchMock.mock.calls[0]?.[0]);
    expect(url).toContain("localityLanguage=en");
    expect(url).not.toContain("localityLanguage=zh");
  });

  it("falls back to locality for the city and to the country code for the country", async () => {
    const fetchMock = vi.fn(async () =>
      fakeGeoResponse({ countryName: "", countryCode: "fr", principalSubdivision: "法兰西岛", locality: "巴黎" }),
    );
    const place = await reverseGeocode(
      { latitude: 48.8566, longitude: 2.3522 },
      { fetchImpl: fetchMock as unknown as typeof fetch },
    );
    expect(place).toEqual({ country: "FR", countryCode: "FR", region: "法兰西岛", city: "巴黎" });
  });

  it("omits an empty city", async () => {
    const fetchMock = vi.fn(async () =>
      fakeGeoResponse({ countryName: "冰岛", countryCode: "IS", principalSubdivision: "", city: "", locality: "" }),
    );
    const place = await reverseGeocode(
      { latitude: 64.1, longitude: -21.9 },
      { fetchImpl: fetchMock as unknown as typeof fetch },
    );
    expect(place).toEqual({ country: "冰岛", countryCode: "IS", region: "" });
    expect("city" in place).toBe(false);
  });

  it("throws GEOCODE_FAILED for HTTP errors, network errors and empty responses", async () => {
    const httpError = vi.fn(async () => fakeGeoResponse({}, 503)) as unknown as typeof fetch;
    await expect(reverseGeocode({ latitude: 1, longitude: 2 }, { fetchImpl: httpError })).rejects.toMatchObject({
      code: "GEOCODE_FAILED",
    });

    const networkError = vi.fn(async () => {
      throw new TypeError("offline");
    }) as unknown as typeof fetch;
    await expect(reverseGeocode({ latitude: 1, longitude: 2 }, { fetchImpl: networkError })).rejects.toMatchObject({
      code: "GEOCODE_FAILED",
    });

    const empty = vi.fn(async () => fakeGeoResponse({ countryName: "", countryCode: "" })) as unknown as typeof fetch;
    await expect(reverseGeocode({ latitude: 1, longitude: 2 }, { fetchImpl: empty })).rejects.toMatchObject({
      code: "GEOCODE_FAILED",
    });
  });
});

describe("locateDevice", () => {
  const originalDescriptor = Object.getOwnPropertyDescriptor(navigator, "geolocation");

  afterEach(() => {
    if (originalDescriptor) Object.defineProperty(navigator, "geolocation", originalDescriptor);
    else Reflect.deleteProperty(navigator, "geolocation");
  });

  it("combines device coordinates with reverse geocoding and returns rounded coordinates only", async () => {
    Object.defineProperty(navigator, "geolocation", {
      configurable: true,
      value: {
        getCurrentPosition: (success: PositionCallback) =>
          success({ coords: { latitude: 35.67619, longitude: 139.65031 } } as GeolocationPosition),
      },
    });
    const fetchMock = vi.fn(async (_input: RequestInfo | URL) =>
      fakeGeoResponse({
        countryName: "日本",
        countryCode: "JP",
        principalSubdivision: "东京都",
        city: "新宿区",
      }),
    );
    const result = await locateDevice({ fetchImpl: fetchMock as unknown as typeof fetch });
    expect(result.coordinates).toEqual({ latitude: 35.68, longitude: 139.65 });
    expect(result.place).toEqual({ country: "日本", countryCode: "JP", region: "东京都", city: "新宿区" });
    const url = String(fetchMock.mock.calls[0]?.[0]);
    expect(url).toContain("latitude=35.68");
    expect(url).toContain("longitude=139.65");
  });

  it("propagates LocationError when the device denies permission", async () => {
    Object.defineProperty(navigator, "geolocation", {
      configurable: true,
      value: {
        getCurrentPosition: (_success: PositionCallback, error?: PositionErrorCallback | null) =>
          error?.({ code: 1 } as GeolocationPositionError),
      },
    });
    const fetchMock = vi.fn(async () => fakeGeoResponse({ countryName: "日本", countryCode: "JP" }));
    const result = locateDevice({ fetchImpl: fetchMock as unknown as typeof fetch });
    await expect(result).rejects.toBeInstanceOf(LocationError);
    await expect(result).rejects.toMatchObject({ code: "DENIED" });
    expect(fetchMock).not.toHaveBeenCalled();
  });
});

describe("getGeolocationPermission", () => {
  it("returns the permission state when supported", async () => {
    const permissions = {
      query: vi.fn(async () => ({ state: "granted" })),
    } as unknown as Permissions;
    expect(await getGeolocationPermission(permissions)).toBe("granted");
    expect(permissions.query).toHaveBeenCalledWith({ name: "geolocation" });
  });

  it("returns unsupported when Permissions API is missing or throws", async () => {
    expect(await getGeolocationPermission(undefined)).toBe("unsupported");
    const throwing = {
      query: vi.fn(async () => {
        throw new Error("not supported");
      }),
    } as unknown as Permissions;
    expect(await getGeolocationPermission(throwing)).toBe("unsupported");
  });
});
