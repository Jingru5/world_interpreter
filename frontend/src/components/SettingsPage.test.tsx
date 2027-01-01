import { DEFAULT_PUBLIC_CONFIG, type PublicConfig } from "@look-understand/shared";
import { act, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { useSettings } from "../hooks/useSettings";
import { ApiClientError, fetchHealth, verifyApiKey } from "../lib/api";
import { LocationError, locateDevice, type DeviceLocationResult } from "../lib/geolocation";
import {
  SETTINGS_STORAGE_KEY,
  createDefaultSettings,
  saveSettings,
  type Settings,
} from "../lib/settings";
import { SettingsPage } from "./SettingsPage";

vi.mock("../lib/api", async (importOriginal) => {
  const actual = await importOriginal<typeof import("../lib/api")>();
  return { ...actual, fetchHealth: vi.fn(), verifyApiKey: vi.fn() };
});

vi.mock("../lib/geolocation", async (importOriginal) => {
  const actual = await importOriginal<typeof import("../lib/geolocation")>();
  return { ...actual, locateDevice: vi.fn() };
});

const fetchHealthMock = vi.mocked(fetchHealth);
const verifyApiKeyMock = vi.mocked(verifyApiKey);
const locateMock = vi.mocked(locateDevice);

const TEST_KEY = "AIzaSyTestKey_0123456789abcdef";
const OTHER_KEY = "AIzaSyOtherKey_9876543210zyxwv";

function deferred<T>() {
  let resolve!: (value: T) => void;
  let reject!: (reason?: unknown) => void;
  const promise = new Promise<T>((res, rej) => {
    resolve = res;
    reject = rej;
  });
  return { promise, resolve, reject };
}

interface HarnessProps {
  config?: PublicConfig;
  historyCount?: number;
  onClearHistory?: () => Promise<void>;
}

function Harness({ config = DEFAULT_PUBLIC_CONFIG, historyCount = 0, onClearHistory = vi.fn(async () => undefined) }: HarnessProps) {
  const { settings, updateSettings, updatePreferences, setManualLocation } = useSettings();
  return (
    <SettingsPage
      config={config}
      settings={settings}
      updateSettings={updateSettings}
      updatePreferences={updatePreferences}
      setManualLocation={setManualLocation}
      historyCount={historyCount}
      onClearHistory={onClearHistory}
    />
  );
}

function storedSettings(): Settings {
  const raw = window.localStorage.getItem(SETTINGS_STORAGE_KEY);
  if (!raw) throw new Error("settings were not persisted");
  return JSON.parse(raw) as Settings;
}

const tokyoPlace: DeviceLocationResult = {
  coordinates: { latitude: 35.68, longitude: 139.65 },
  place: { country: "日本", countryCode: "JP", region: "东京都", city: "新宿区" },
};

beforeEach(() => {
  fetchHealthMock.mockReset();
  verifyApiKeyMock.mockReset();
  locateMock.mockReset();
});

describe("SettingsPage rendering", () => {
  it("renders all sections with default values", () => {
    render(<Harness />);

    expect(screen.getByRole("heading", { level: 1, name: "设置" })).toBeInTheDocument();
    for (const title of ["AI 密钥", "应用与翻译语言", "字体大小", "位置", "上下文偏好", "历史记录", "关于与隐私"]) {
      expect(screen.getByRole("heading", { level: 2, name: title })).toBeInTheDocument();
    }

    const select = screen.getByLabelText("界面语言与翻译/解释语言") as HTMLSelectElement;
    expect(select.value).toBe("zh-CN");
    expect(within(select).getByRole("option", { name: "简体中文" })).toBeInTheDocument();
    expect(within(select).getByRole("option", { name: "English" })).toBeInTheDocument();

    expect(screen.getByRole("switch", { name: "自动定位位置" })).toHaveAttribute("aria-checked", "true");
    expect(screen.getByRole("switch", { name: "锁定手动位置" })).toHaveAttribute("aria-checked", "false");

    const styleGroup = within(screen.getByRole("radiogroup", { name: "解释风格" }));
    expect(styleGroup.getByRole("radio", { name: /标准/ })).toHaveAttribute("aria-checked", "true");
    expect(styleGroup.getByRole("radio", { name: /简洁/ })).toHaveAttribute("aria-checked", "false");
    expect(styleGroup.getByRole("radio", { name: /详细/ })).toHaveAttribute("aria-checked", "false");

    const fontGroup = within(screen.getByRole("radiogroup", { name: "AI 回复字体大小" }));
    expect(fontGroup.getByRole("radio", { name: /标准/ })).toHaveAttribute("aria-checked", "true");
    expect(fontGroup.getByRole("radio", { name: /大号/ })).toHaveAttribute("aria-checked", "false");
    expect(fontGroup.getByRole("radio", { name: /特大/ })).toHaveAttribute("aria-checked", "false");
    expect(screen.getByLabelText("字号预览")).toHaveAttribute("data-size", "normal");
    for (const label of ["文化背景", "日期与时间", "季节感知", "当地活动"]) {
      expect(screen.getByRole("switch", { name: label })).toHaveAttribute("aria-checked", "true");
    }

    expect(screen.getByText("当前生效的位置")).toBeInTheDocument();
    expect(screen.getByText("未设置（暂不结合位置信息）")).toBeInTheDocument();
    expect(screen.getByText(/还没有保存的识别记录。/)).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "清除历史记录" })).toBeDisabled();
    expect(screen.getByText("v1.0.0")).toBeInTheDocument();
    expect(screen.getByText(DEFAULT_PUBLIC_CONFIG.aiDisclosure)).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "检查服务状态" })).toBeInTheDocument();
    expect(screen.getByText("Look & Understand · v1.0.0")).toBeInTheDocument();

    const datalist = document.getElementById("country-options");
    expect(datalist?.tagName).toBe("DATALIST");
    expect(datalist?.querySelectorAll("option").length).toBeGreaterThan(20);
  });

  it("keeps a saved target language selectable even if the server list omits it", () => {
    saveSettings({ ...createDefaultSettings(), targetLanguage: "en" });
    render(
      <Harness
        config={{
          ...DEFAULT_PUBLIC_CONFIG,
          targetLanguages: [{ code: "zh-CN", label: "简体中文" }],
          defaultTargetLanguage: "zh-CN",
        }}
      />,
    );
    const select = screen.getByLabelText("界面语言与翻译/解释语言") as HTMLSelectElement;
    expect(select.value).toBe("en");
    expect(screen.getByRole("option", { name: "en" })).toBeInTheDocument();
  });

  it("updates and persists the target language", async () => {
    const user = userEvent.setup();
    const config: PublicConfig = {
      ...DEFAULT_PUBLIC_CONFIG,
      targetLanguages: [
        { code: "zh-CN", label: "简体中文" },
        { code: "ja", label: "日本語" },
      ],
    };
    render(<Harness config={config} />);

    await user.selectOptions(screen.getByLabelText("界面语言与翻译/解释语言"), "ja");
    expect((screen.getByLabelText("界面语言与翻译/解释语言") as HTMLSelectElement).value).toBe("ja");
    expect(storedSettings().targetLanguage).toBe("ja");
  });

  it("updates toggles, explanation style and preference switches", async () => {
    const user = userEvent.setup();
    render(<Harness />);

    const autoDetect = screen.getByRole("switch", { name: "自动定位位置" });
    await user.click(autoDetect);
    expect(autoDetect).toHaveAttribute("aria-checked", "false");
    expect(storedSettings().autoDetect).toBe(false);

    const styleGroup = within(screen.getByRole("radiogroup", { name: "解释风格" }));
    await user.click(styleGroup.getByRole("radio", { name: /详细/ }));
    expect(styleGroup.getByRole("radio", { name: /详细/ })).toHaveAttribute("aria-checked", "true");
    expect(styleGroup.getByRole("radio", { name: /标准/ })).toHaveAttribute("aria-checked", "false");
    expect(storedSettings().preferences.explanationStyle).toBe("detailed");

    const seasonal = screen.getByRole("switch", { name: "季节感知" });
    await user.click(seasonal);
    expect(seasonal).toHaveAttribute("aria-checked", "false");
    expect(storedSettings().preferences.seasonalContext).toBe(false);
    expect(storedSettings().preferences.culturalContext).toBe(true);
    expect(storedSettings().preferences.localEvents).toBe(true);
  });

  it("updates and persists the AI response font size and previews it", async () => {
    const user = userEvent.setup();
    render(<Harness />);

    const fontGroup = within(screen.getByRole("radiogroup", { name: "AI 回复字体大小" }));
    const preview = screen.getByLabelText("字号预览");
    expect(preview).toHaveAttribute("data-size", "normal");

    await user.click(fontGroup.getByRole("radio", { name: /大号/ }));
    expect(fontGroup.getByRole("radio", { name: /大号/ })).toHaveAttribute("aria-checked", "true");
    expect(fontGroup.getByRole("radio", { name: /标准/ })).toHaveAttribute("aria-checked", "false");
    expect(preview).toHaveAttribute("data-size", "large");
    expect(storedSettings().responseFontSize).toBe("large");

    await user.click(fontGroup.getByRole("radio", { name: /特大/ }));
    expect(preview).toHaveAttribute("data-size", "xlarge");
    expect(storedSettings().responseFontSize).toBe("xlarge");
    // Display-only: explanation style and language are untouched.
    expect(storedSettings().preferences.explanationStyle).toBe("normal");
    expect(storedSettings().targetLanguage).toBe("zh-CN");
  });
});

describe("SettingsPage location", () => {
  it("resolves manual location fields in order and locks them when requested", async () => {
    const user = userEvent.setup();
    render(<Harness />);

    await user.type(screen.getByLabelText("国家 / 地区"), "日本");
    expect(screen.getByText("日本（手动）")).toBeInTheDocument();

    await user.type(screen.getByLabelText("省 / 州 / 地区"), "东京都");
    await user.type(screen.getByLabelText("城市（选填）"), "新宿区");
    expect(screen.getByText("日本 · 东京都 · 新宿区（手动）")).toBeInTheDocument();

    await user.click(screen.getByRole("switch", { name: "锁定手动位置" }));
    expect(screen.getByText("日本 · 东京都 · 新宿区（手动 · 已锁定）")).toBeInTheDocument();
    expect(storedSettings().manualLocation).toEqual({ country: "日本", region: "东京都", city: "新宿区" });
    expect(storedSettings().manualLocked).toBe(true);
  });

  it("fetches the current location, shows busy/success status and stores only city-level info", async () => {
    const user = userEvent.setup();
    const pending = deferred<DeviceLocationResult>();
    locateMock.mockReturnValue(pending.promise);
    render(<Harness />);

    await user.click(screen.getByRole("button", { name: "获取当前位置" }));
    expect(screen.getByRole("button", { name: "正在定位…" })).toBeDisabled();
    expect(screen.getByText("正在获取当前位置…")).toBeInTheDocument();

    await act(async () => {
      pending.resolve(tokyoPlace);
    });

    expect(await screen.findByText("位置已更新为：日本 · 东京都 · 新宿区。")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "获取当前位置" })).toBeEnabled();
    expect(screen.getByText("上次定位：日本 · 东京都 · 新宿区")).toBeInTheDocument();
    expect(screen.getByText("日本 · 东京都 · 新宿区（自动定位）")).toBeInTheDocument();

    const stored = storedSettings();
    expect(stored.detectedLocation).toMatchObject({
      country: "日本",
      countryCode: "JP",
      region: "东京都",
      city: "新宿区",
    });
    expect(typeof stored.detectedLocation?.detectedAt).toBe("number");
    const raw = window.localStorage.getItem(SETTINGS_STORAGE_KEY) ?? "";
    expect(raw).not.toMatch(/latitude|longitude|35\.68|139\.65/);
  });

  it("shows geolocation errors in Chinese and re-enables the button", async () => {
    const user = userEvent.setup();
    locateMock.mockRejectedValueOnce(new LocationError("DENIED"));
    render(<Harness />);

    await user.click(screen.getByRole("button", { name: "获取当前位置" }));
    expect(await screen.findByRole("alert")).toHaveTextContent(
      "定位权限被拒绝。请在浏览器设置中允许位置访问，或手动填写位置。",
    );
    expect(screen.getByRole("button", { name: "获取当前位置" })).toBeEnabled();
    expect(screen.getByText("未设置（暂不结合位置信息）")).toBeInTheDocument();

    locateMock.mockRejectedValueOnce(new Error("unexpected"));
    await user.click(screen.getByRole("button", { name: "获取当前位置" }));
    expect(await screen.findByText("获取位置失败，请稍后重试或手动填写位置。")).toBeInTheDocument();
  });

  it("lets the user unlock a manual location so the detected location applies again", async () => {
    const user = userEvent.setup();
    saveSettings({
      ...createDefaultSettings(),
      autoDetect: true,
      manualLocked: true,
      manualLocation: { country: "日本", region: "东京都", city: "新宿区" },
      detectedLocation: {
        country: "澳大利亚",
        countryCode: "AU",
        region: "新南威尔士",
        city: "悉尼",
        detectedAt: Date.now(),
      },
    });
    render(<Harness />);

    expect(screen.getByText("日本 · 东京都 · 新宿区（手动 · 已锁定）")).toBeInTheDocument();
    const lock = screen.getByRole("switch", { name: "锁定手动位置" });
    expect(lock).toHaveAttribute("aria-checked", "true");

    await user.click(lock);
    expect(screen.getByText("澳大利亚 · 新南威尔士 · 悉尼（自动定位）")).toBeInTheDocument();
    expect(storedSettings().manualLocked).toBe(false);
  });
});

describe("SettingsPage history and service check", () => {
  it("requires an explicit confirmation before clearing history", async () => {
    const user = userEvent.setup();
    const onClearHistory = vi.fn(async () => undefined);
    render(<Harness historyCount={3} onClearHistory={onClearHistory} />);

    expect(screen.getByText(/当前在本机保存了 3 条识别记录（最多保留 30 条）。/)).toBeInTheDocument();
    const clearButton = screen.getByRole("button", { name: "清除历史记录" });
    expect(clearButton).toBeEnabled();

    await user.click(clearButton);
    const confirm = screen.getByRole("alertdialog", { name: "确认清除历史记录" });
    expect(confirm).toHaveTextContent("确定要清除全部 3 条历史记录吗？此操作无法撤销。");
    expect(onClearHistory).not.toHaveBeenCalled();

    await user.click(within(confirm).getByRole("button", { name: "取消" }));
    expect(screen.queryByRole("alertdialog")).not.toBeInTheDocument();
    expect(onClearHistory).not.toHaveBeenCalled();

    await user.click(screen.getByRole("button", { name: "清除历史记录" }));
    const confirmAgain = screen.getByRole("alertdialog", { name: "确认清除历史记录" });
    await user.click(within(confirmAgain).getByRole("button", { name: "确认清除" }));

    await waitFor(() => expect(onClearHistory).toHaveBeenCalledTimes(1));
    expect(screen.queryByRole("alertdialog")).not.toBeInTheDocument();
    expect(await screen.findByText("历史记录已清除。")).toBeInTheDocument();
  });

  it("reports healthy and unreachable service states in Chinese without mentioning server keys", async () => {
    const user = userEvent.setup();
    render(<Harness />);

    fetchHealthMock.mockResolvedValueOnce({
      status: "ok",
      time: "2027-01-01T00:00:00.000Z",
    });
    await user.click(screen.getByRole("button", { name: "检查服务状态" }));
    expect(await screen.findByText("服务运行正常。")).toBeInTheDocument();

    fetchHealthMock.mockRejectedValueOnce(new ApiClientError("NETWORK_ERROR", "网络连接失败，请检查网络后重试。"));
    await user.click(screen.getByRole("button", { name: "检查服务状态" }));
    expect(await screen.findByText("网络连接失败，请检查网络后重试。")).toBeInTheDocument();
    expect(fetchHealthMock).toHaveBeenCalledTimes(2);
    expect(screen.getByRole("button", { name: "检查服务状态" })).toBeEnabled();
  });
});

describe("SettingsPage API key", () => {
  it("shows an empty state, masks the input and toggles visibility", async () => {
    const user = userEvent.setup();
    render(<Harness />);

    const input = screen.getByLabelText("Gemini API 密钥") as HTMLInputElement;
    expect(input.type).toBe("password");
    expect(input.value).toBe("");
    expect(input).toHaveAttribute("autocomplete", "off");
    expect(input).toHaveAttribute("spellcheck", "false");
    expect(screen.getByText("尚未保存密钥，暂时无法分析图片。")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "清除" })).toBeDisabled();

    const toggle = screen.getByRole("button", { name: "显示" });
    expect(toggle).toHaveAttribute("aria-pressed", "false");
    await user.click(toggle);
    expect(input.type).toBe("text");
    expect(screen.getByRole("button", { name: "隐藏" })).toHaveAttribute("aria-pressed", "true");
    await user.click(screen.getByRole("button", { name: "隐藏" }));
    expect(input.type).toBe("password");
  });

  it("saves a trimmed, format-valid key to localStorage and shows only its last 4 characters", async () => {
    const user = userEvent.setup();
    render(<Harness />);

    const input = screen.getByLabelText("Gemini API 密钥") as HTMLInputElement;
    await user.click(input);
    await user.paste(`  ${TEST_KEY}  `);
    await user.click(screen.getByRole("button", { name: "保存" }));

    expect(await screen.findByText("密钥已保存到本机浏览器。")).toBeInTheDocument();
    expect(storedSettings().apiKey).toBe(TEST_KEY);
    expect(input.value).toBe(TEST_KEY);
    expect(screen.getByText("已保存密钥：••••••••cdef（仅保存在本机浏览器）")).toBeInTheDocument();
    expect(document.body.textContent).not.toContain(TEST_KEY);
    expect(screen.getByRole("button", { name: "清除" })).toBeEnabled();
  });

  it("accepts new-format AQ. keys (with a dot) when testing and saving", async () => {
    const user = userEvent.setup();
    const aqKey = "AQ.Ab8RN6FakeKey_0123456789abcdefghijklmnopqrstuvwxyz";
    verifyApiKeyMock.mockResolvedValueOnce({ valid: true });
    render(<Harness />);

    const input = screen.getByLabelText("Gemini API 密钥") as HTMLInputElement;
    await user.type(input, aqKey);
    await user.click(screen.getByRole("button", { name: "测试密钥" }));
    expect(await screen.findByText("密钥有效。点击「保存」后即可用于分析。")).toBeInTheDocument();
    expect(verifyApiKeyMock).toHaveBeenCalledWith(aqKey);
    expect(window.localStorage.getItem(SETTINGS_STORAGE_KEY)).toBeNull();

    await user.click(screen.getByRole("button", { name: "保存" }));
    expect(await screen.findByText("密钥已保存到本机浏览器。")).toBeInTheDocument();
    expect(storedSettings().apiKey).toBe(aqKey);
    expect(input.value).toBe(aqKey);
    expect(screen.getByText("已保存密钥：••••••••wxyz（仅保存在本机浏览器）")).toBeInTheDocument();
    expect(document.body.textContent).not.toContain(aqKey);
  });

  it("rejects empty or malformed keys when saving without calling the API", async () => {
    const user = userEvent.setup();
    render(<Harness />);

    await user.click(screen.getByRole("button", { name: "保存" }));
    expect(await screen.findByRole("alert")).toHaveTextContent("请先填写 Gemini API 密钥。");
    expect(window.localStorage.getItem(SETTINGS_STORAGE_KEY)).toBeNull();

    const input = screen.getByLabelText("Gemini API 密钥");
    await user.type(input, "bad key with $ymbols");
    await user.click(screen.getByRole("button", { name: "保存" }));
    expect(await screen.findByRole("alert")).toHaveTextContent(
      "密钥格式看起来不正确，应为 20–200 位字母、数字、点（.）、下划线或连字符。",
    );
    expect(window.localStorage.getItem(SETTINGS_STORAGE_KEY)).toBeNull();
    expect(verifyApiKeyMock).not.toHaveBeenCalled();

    await user.clear(input);
    await user.type(input, "AQ.Ab8RN6FakeKey_0123456789*abcdefghijklmnopqrstuvwxyz");
    await user.click(screen.getByRole("button", { name: "保存" }));
    expect(await screen.findByRole("alert")).toHaveTextContent("密钥格式看起来不正确");
    expect(window.localStorage.getItem(SETTINGS_STORAGE_KEY)).toBeNull();
    expect(verifyApiKeyMock).not.toHaveBeenCalled();
  });

  it("prefills a saved key masked, and clears it on request", async () => {
    const user = userEvent.setup();
    saveSettings({ ...createDefaultSettings(), apiKey: TEST_KEY });
    render(<Harness />);

    const input = screen.getByLabelText("Gemini API 密钥") as HTMLInputElement;
    expect(input.type).toBe("password");
    expect(input.value).toBe(TEST_KEY);
    expect(screen.getByText("已保存密钥：••••••••cdef（仅保存在本机浏览器）")).toBeInTheDocument();

    await user.click(screen.getByRole("button", { name: "显示" }));
    expect(input.type).toBe("text");
    await user.click(screen.getByRole("button", { name: "清除" }));
    expect(await screen.findByText("已清除保存的密钥。")).toBeInTheDocument();
    expect(storedSettings().apiKey).toBe("");
    expect(input.value).toBe("");
    expect(input.type).toBe("password");
    expect(screen.getByText("尚未保存密钥，暂时无法分析图片。")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "清除" })).toBeDisabled();
  });

  it("tests the saved key when the draft is blank and reports success", async () => {
    const user = userEvent.setup();
    saveSettings({ ...createDefaultSettings(), apiKey: TEST_KEY });
    verifyApiKeyMock.mockResolvedValueOnce({ valid: true });
    render(<Harness />);

    const input = screen.getByLabelText("Gemini API 密钥");
    await user.clear(input);
    await user.click(screen.getByRole("button", { name: "测试密钥" }));

    expect(await screen.findByText("密钥有效，可以正常使用。")).toBeInTheDocument();
    expect(verifyApiKeyMock).toHaveBeenCalledTimes(1);
    expect(verifyApiKeyMock).toHaveBeenCalledWith(TEST_KEY);
    expect(screen.getByRole("button", { name: "测试密钥" })).toBeEnabled();
  });

  it("tests a draft key before saving and tells the user to save it", async () => {
    const user = userEvent.setup();
    saveSettings({ ...createDefaultSettings(), apiKey: TEST_KEY });
    const pending = deferred<{ valid: boolean }>();
    verifyApiKeyMock.mockReturnValueOnce(pending.promise);
    render(<Harness />);

    const input = screen.getByLabelText("Gemini API 密钥");
    await user.clear(input);
    await user.type(input, OTHER_KEY);
    await user.click(screen.getByRole("button", { name: "测试密钥" }));
    expect(screen.getByRole("button", { name: "正在测试…" })).toBeDisabled();
    expect(screen.getByText("正在验证密钥…")).toBeInTheDocument();

    await act(async () => {
      pending.resolve({ valid: true });
    });
    expect(await screen.findByText("密钥有效。点击「保存」后即可用于分析。")).toBeInTheDocument();
    expect(verifyApiKeyMock).toHaveBeenCalledWith(OTHER_KEY);
    // The saved key is unchanged until the user explicitly saves.
    expect(storedSettings().apiKey).toBe(TEST_KEY);
    expect(screen.getByRole("button", { name: "测试密钥" })).toBeEnabled();
  });

  it("validates the key format locally before testing", async () => {
    const user = userEvent.setup();
    render(<Harness />);

    await user.click(screen.getByRole("button", { name: "测试密钥" }));
    expect(await screen.findByRole("alert")).toHaveTextContent("请先填写或保存 Gemini API 密钥，再测试。");
    expect(verifyApiKeyMock).not.toHaveBeenCalled();

    await user.type(screen.getByLabelText("Gemini API 密钥"), "too short");
    await user.click(screen.getByRole("button", { name: "测试密钥" }));
    expect(await screen.findByRole("alert")).toHaveTextContent("密钥格式看起来不正确");
    expect(verifyApiKeyMock).not.toHaveBeenCalled();
  });

  it("shows upstream key rejection messages and re-enables the test button", async () => {
    const user = userEvent.setup();
    saveSettings({ ...createDefaultSettings(), apiKey: TEST_KEY });
    verifyApiKeyMock.mockRejectedValueOnce(
      new ApiClientError("API_KEY_INVALID", "API 密钥无效或无权使用 Gemini 服务，请检查密钥后重试。", { status: 401 }),
    );
    render(<Harness />);

    await user.click(screen.getByRole("button", { name: "测试密钥" }));
    expect(await screen.findByRole("alert")).toHaveTextContent("API 密钥无效或无权使用 Gemini 服务，请检查密钥后重试。");
    expect(screen.getByRole("button", { name: "测试密钥" })).toBeEnabled();
  });

  it("links to Google AI Studio and documents the key caveats and privacy bullet", () => {
    render(<Harness />);

    const link = screen.getByRole("link", { name: /Google AI Studio/ });
    expect(link).toHaveAttribute("href", "https://aistudio.google.com/apikey");
    expect(link).toHaveAttribute("target", "_blank");
    expect(link.getAttribute("rel") ?? "").toContain("noopener");

    expect(screen.getByText(/localStorage/)).toBeInTheDocument();
    expect(screen.getByText(/配额或预算上限/)).toBeInTheDocument();
    expect(screen.getByText(/网站引用来源/)).toBeInTheDocument();
    expect(screen.getAllByText(/不会被记录或保存/).length).toBeGreaterThan(0);
  });
});
