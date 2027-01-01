import { act, render, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { getGeolocationPermission, locateDevice, type DeviceLocationResult } from "../lib/geolocation";
import { createDefaultSettings, type Settings } from "../lib/settings";
import { useGrantedLocationRefresh } from "./useGrantedLocationRefresh";

vi.mock("../lib/geolocation", async (importOriginal) => {
  const actual = await importOriginal<typeof import("../lib/geolocation")>();
  return { ...actual, getGeolocationPermission: vi.fn(), locateDevice: vi.fn() };
});

const permissionMock = vi.mocked(getGeolocationPermission);
const locateMock = vi.mocked(locateDevice);
const HOUR = 60 * 60 * 1000;

const tokyo: DeviceLocationResult = {
  coordinates: { latitude: 35.68, longitude: 139.65 },
  place: { country: "日本", countryCode: "JP", region: "东京都", city: "新宿区" },
};

function Harness({ settings, updateSettings }: { settings: Settings; updateSettings: (patch: Partial<Settings>) => void }) {
  useGrantedLocationRefresh(settings, updateSettings);
  return null;
}

function setup(overrides: Partial<Settings> = {}) {
  const settings: Settings = { ...createDefaultSettings(), ...overrides };
  const updateSettings = vi.fn<(patch: Partial<Settings>) => void>();
  render(<Harness settings={settings} updateSettings={updateSettings} />);
  return { settings, updateSettings };
}

async function flushAsync(): Promise<void> {
  await act(async () => {
    await new Promise((resolve) => setTimeout(resolve, 0));
  });
}

beforeEach(() => {
  permissionMock.mockReset();
  locateMock.mockReset();
});

describe("useGrantedLocationRefresh", () => {
  it("does nothing when auto-location is off", async () => {
    setup({ autoDetect: false });
    await flushAsync();
    expect(permissionMock).not.toHaveBeenCalled();
    expect(locateMock).not.toHaveBeenCalled();
  });

  it("only reads geolocation silently when permission was already granted", async () => {
    permissionMock.mockResolvedValue("prompt");
    const { updateSettings } = setup();
    await waitFor(() => expect(permissionMock).toHaveBeenCalledTimes(1));
    await flushAsync();
    expect(locateMock).not.toHaveBeenCalled();
    expect(updateSettings).not.toHaveBeenCalled();
  });

  it("skips the lookup when a recent detected location exists", async () => {
    permissionMock.mockResolvedValue("granted");
    setup({
      detectedLocation: {
        country: "日本",
        countryCode: "JP",
        region: "东京都",
        city: "新宿区",
        detectedAt: Date.now() - HOUR,
      },
    });
    await flushAsync();
    expect(permissionMock).not.toHaveBeenCalled();
    expect(locateMock).not.toHaveBeenCalled();
  });

  it("refreshes a stale detected location when permission is granted", async () => {
    permissionMock.mockResolvedValue("granted");
    locateMock.mockResolvedValue(tokyo);
    const { updateSettings } = setup({
      detectedLocation: {
        country: "澳大利亚",
        countryCode: "AU",
        region: "新南威尔士",
        city: "悉尼",
        detectedAt: Date.now() - 2 * 24 * HOUR,
      },
    });

    await waitFor(() => expect(updateSettings).toHaveBeenCalledTimes(1));
    const patch = updateSettings.mock.calls[0]?.[0];
    expect(Object.keys(patch ?? {})).toEqual(["detectedLocation"]);
    expect(patch?.detectedLocation).toMatchObject({
      country: "日本",
      countryCode: "JP",
      region: "东京都",
      city: "新宿区",
    });
    expect(typeof patch?.detectedLocation?.detectedAt).toBe("number");
    expect(JSON.stringify(patch)).not.toMatch(/latitude|longitude|35\.68|139\.65/);
  });

  it("stays silent when locating fails", async () => {
    permissionMock.mockResolvedValue("granted");
    locateMock.mockRejectedValue(new Error("denied"));
    const { updateSettings } = setup();
    await waitFor(() => expect(locateMock).toHaveBeenCalledTimes(1));
    await flushAsync();
    expect(updateSettings).not.toHaveBeenCalled();
  });
});
