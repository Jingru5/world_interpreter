import "fake-indexeddb/auto";
import { DEFAULT_PUBLIC_CONFIG, type AnalysisResult, type PublicConfig } from "@look-understand/shared";
import { render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { App } from "./App";
import { clearHistory, listHistory, saveHistoryEntry } from "./lib/history";
import { compressImage, createThumbnail } from "./lib/image/compress";
import { SETTINGS_STORAGE_KEY, createDefaultSettings, saveSettings } from "./lib/settings";
import { makeAnalysisResult, makeEntry } from "./test/fixtures";

vi.mock("./lib/image/compress", async (importOriginal) => {
  const actual = await importOriginal<typeof import("./lib/image/compress")>();
  return { ...actual, compressImage: vi.fn(), createThumbnail: vi.fn() };
});

const compressMock = vi.mocked(compressImage);
const thumbnailMock = vi.mocked(createThumbnail);

const COMPRESSED_URL = "data:image/jpeg;base64,COMPRESSED";
const THUMB_URL = "data:image/jpeg;base64,THUMB";
const TEST_KEY = "AIzaSyTestKey_0123456789abcdef";

function ok(body: unknown, status = 200): Response {
  return { ok: status >= 200 && status < 300, status, json: async () => body } as unknown as Response;
}

function mockApi(options: { config?: Partial<PublicConfig>; analyze?: AnalysisResult } = {}) {
  return vi.spyOn(globalThis, "fetch").mockImplementation(async (input: RequestInfo | URL) => {
    const url = typeof input === "string" ? input : input instanceof URL ? input.toString() : input.url;
    if (url.endsWith("/api/config")) {
      return ok({ ok: true, data: { ...DEFAULT_PUBLIC_CONFIG, ...options.config } });
    }
    if (url.endsWith("/api/analyze") && options.analyze) {
      return ok({ ok: true, data: options.analyze, meta: { requestId: "req-e2e" } });
    }
    if (url.endsWith("/api/health")) {
      return ok({ ok: true, data: { status: "ok", time: "2027-01-01T00:00:00.000Z" } });
    }
    if (url.endsWith("/api/verify-key")) {
      return ok({ ok: true, data: { valid: true } });
    }
    throw new Error(`Unexpected fetch: ${url}`);
  });
}

function imageFile(name = "menu.jpg", type = "image/jpeg"): File {
  return new File(["fake-image-bytes"], name, { type });
}

beforeEach(async () => {
  await clearHistory();
  compressMock.mockReset();
  thumbnailMock.mockReset();
  compressMock.mockResolvedValue({
    dataUrl: COMPRESSED_URL,
    blob: new Blob(["jpeg"], { type: "image/jpeg" }),
    width: 1280,
    height: 960,
    byteLength: 4,
  });
  thumbnailMock.mockResolvedValue({ dataUrl: THUMB_URL, width: 320, height: 240 });
});

describe("App shell", () => {
  it("lands on the translate tab, loads remote config and switches tabs", async () => {
    const user = userEvent.setup();
    const fetchSpy = mockApi({ config: { version: "9.9.9" } });
    render(<App />);

    expect(screen.getByRole("heading", { level: 1, name: "Look & Understand" })).toBeInTheDocument();
    const nav = screen.getByRole("navigation", { name: "主导航" });
    const translateTab = within(nav).getByRole("button", { name: "翻译" });
    const settingsTab = within(nav).getByRole("button", { name: "设置" });
    expect(translateTab).toHaveAttribute("aria-current", "page");
    expect(settingsTab).not.toHaveAttribute("aria-current");

    await user.click(settingsTab);
    expect(screen.getByRole("heading", { level: 1, name: "设置" })).toBeInTheDocument();
    expect(screen.queryByRole("heading", { level: 1, name: "Look & Understand" })).not.toBeInTheDocument();
    expect(settingsTab).toHaveAttribute("aria-current", "page");
    expect(translateTab).not.toHaveAttribute("aria-current");

    // Remote config replaces the defaults once /api/config resolves.
    expect(await screen.findByText("Look & Understand · v9.9.9")).toBeInTheDocument();
    expect(fetchSpy).toHaveBeenCalledWith("/api/config", expect.objectContaining({ method: "GET" }));

    await user.click(translateTab);
    expect(screen.getByRole("heading", { level: 1, name: "Look & Understand" })).toBeInTheDocument();
    expect(screen.queryByRole("heading", { level: 1, name: "设置" })).not.toBeInTheDocument();
  });

  it("falls back to default config when /api/config fails", async () => {
    vi.spyOn(globalThis, "fetch").mockRejectedValue(new TypeError("offline"));
    const user = userEvent.setup();
    render(<App />);

    await user.click(screen.getByRole("button", { name: "设置" }));
    expect(await screen.findByText("Look & Understand · v1.0.0")).toBeInTheDocument();
    expect(screen.getByRole("heading", { level: 1, name: "设置" })).toBeInTheDocument();
  });

  it("warns on the translate tab without a key and navigates to Settings from the banner", async () => {
    const user = userEvent.setup();
    mockApi();
    render(<App />);

    expect(screen.getByText(/尚未设置 Gemini API 密钥，暂时无法分析图片/)).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "前往设置" }));
    expect(screen.getByRole("heading", { level: 1, name: "设置" })).toBeInTheDocument();
    expect(screen.getByRole("heading", { level: 2, name: "AI 密钥" })).toBeInTheDocument();
  });

  it("saves a personal key in Settings and sends it from the Translate tab", async () => {
    const user = userEvent.setup();
    const result = makeAnalysisResult({ title: "自动售货机饮料" });
    const fetchSpy = mockApi({ analyze: result });
    render(<App />);

    await user.click(screen.getByRole("button", { name: "前往设置" }));
    const keyInput = screen.getByLabelText("Gemini API 密钥");
    await user.click(keyInput);
    await user.paste(TEST_KEY);
    await user.click(screen.getByRole("button", { name: "保存" }));
    expect(await screen.findByText("密钥已保存到本机浏览器。")).toBeInTheDocument();
    expect(screen.getByText("已保存密钥：••••••••cdef（仅保存在本机浏览器）")).toBeInTheDocument();

    await user.click(screen.getByRole("button", { name: "翻译" }));
    expect(screen.queryByText(/尚未设置 Gemini API 密钥/)).not.toBeInTheDocument();
    expect(screen.getByRole("heading", { level: 1, name: "Look & Understand" })).toBeInTheDocument();

    const input = screen.getByLabelText("选择要识别的照片") as HTMLInputElement;
    await user.upload(input, imageFile());
    const preview = await screen.findByRole("dialog", { name: "确认图片" });
    await user.click(within(preview).getByRole("button", { name: "开始分析" }));

    const resultDialog = await screen.findByRole("dialog", { name: "识别结果" });
    expect(within(resultDialog).getByRole("heading", { level: 1, name: "自动售货机饮料" })).toBeInTheDocument();
    const analyzeCall = fetchSpy.mock.calls.find(([url]) => String(url).endsWith("/api/analyze"));
    expect(analyzeCall).toBeDefined();
    const headers = (analyzeCall?.[1]?.headers ?? {}) as Record<string, string>;
    expect(headers["x-gemini-api-key"]).toBe(TEST_KEY);
    expect(String(analyzeCall?.[1]?.body)).not.toContain(TEST_KEY);
  });

  it("unifies the app UI and AI target language behind one persisted selector", async () => {
    const user = userEvent.setup();
    const result = makeAnalysisResult({ title: "Tonkotsu ramen", language: "en" });
    const fetchSpy = mockApi({ analyze: result });
    saveSettings({ ...createDefaultSettings(), apiKey: TEST_KEY });
    render(<App />);

    const select = await screen.findByLabelText("应用与翻译语言") as HTMLSelectElement;
    await user.selectOptions(select, "en");

    expect(screen.getByText("See it. Understand it.")).toBeInTheDocument();
    expect(screen.getByRole("navigation", { name: "Main navigation" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Translate" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Settings" })).toBeInTheDocument();
    expect(document.documentElement.lang).toBe("en");
    expect(document.title).toBe("Look & Understand · See it. Understand it.");
    const stored = JSON.parse(window.localStorage.getItem(SETTINGS_STORAGE_KEY) ?? "{}") as {
      targetLanguage?: string;
    };
    expect(stored.targetLanguage).toBe("en");

    const input = screen.getByLabelText("Choose a photo to analyze") as HTMLInputElement;
    await user.upload(input, imageFile());
    const preview = await screen.findByRole("dialog", { name: "Confirm photo" });
    expect(within(preview).getByText("menu.jpg · Standard mode")).toBeInTheDocument();
    await user.click(within(preview).getByRole("button", { name: "Start analysis" }));

    const resultDialog = await screen.findByRole("dialog", { name: "Result" });
    expect(within(resultDialog).getByRole("heading", { level: 1, name: "Tonkotsu ramen" })).toBeInTheDocument();
    expect(within(resultDialog).getByText("AI confidence: about 92%")).toBeInTheDocument();
    expect(within(resultDialog).getByRole("button", { name: "Show staff/doctor (日语)" })).toBeInTheDocument();

    const analyzeCall = fetchSpy.mock.calls.find(([url]) => String(url).endsWith("/api/analyze"));
    expect(analyzeCall).toBeDefined();
    const body = JSON.parse(String(analyzeCall?.[1]?.body)) as { context: { targetLanguage: string } };
    expect(body.context.targetLanguage).toBe("en");

    await user.click(within(resultDialog).getByRole("button", { name: "Back" }));
    await user.click(screen.getByRole("button", { name: "Settings" }));
    expect(screen.getByRole("heading", { level: 1, name: "Settings" })).toBeInTheDocument();
    expect(screen.getByRole("heading", { level: 2, name: "App & translation language" })).toBeInTheDocument();
    expect(screen.getByRole("heading", { level: 2, name: "AI key" })).toBeInTheDocument();
    const settingsSelect = screen.getByLabelText("App language and translation/explanation language") as HTMLSelectElement;
    expect(settingsSelect.value).toBe("en");

    await user.selectOptions(settingsSelect, "zh-CN");
    expect(screen.getByRole("heading", { level: 1, name: "设置" })).toBeInTheDocument();
    expect(screen.getByRole("heading", { level: 2, name: "AI 密钥" })).toBeInTheDocument();
  });
});

describe("App history and result overlay", () => {
  it("loads saved history from IndexedDB and opens an entry in the result overlay", async () => {
    const user = userEvent.setup();
    mockApi();
    const result = makeAnalysisResult({ title: "浅草寺御守" });
    await saveHistoryEntry(makeEntry({ id: "saved-1", createdAt: Date.now() - 5_000, title: "浅草寺御守", result }));

    render(<App />);

    expect(await screen.findByRole("heading", { name: "最近识别" })).toBeInTheDocument();
    expect(screen.getByText("共 1 条 · 仅保存在本机")).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: /浅草寺御守/ }));

    const dialog = screen.getByRole("dialog", { name: "识别结果" });
    expect(within(dialog).getByRole("heading", { level: 1, name: "浅草寺御守" })).toBeInTheDocument();
    expect(document.body.style.overflow).toBe("hidden");

    await user.click(within(dialog).getByRole("button", { name: "返回" }));
    expect(screen.queryByRole("dialog", { name: "识别结果" })).not.toBeInTheDocument();
    expect(document.body.style.overflow).toBe("");
  });

  it("runs upload → analyze → result → saved history → clear history end to end", async () => {
    const user = userEvent.setup();
    const result = makeAnalysisResult();
    const fetchSpy = mockApi({ analyze: result });
    saveSettings({ ...createDefaultSettings(), apiKey: TEST_KEY });
    render(<App />);

    const input = screen.getByLabelText("选择要识别的照片") as HTMLInputElement;
    await user.upload(input, imageFile());
    const preview = await screen.findByRole("dialog", { name: "确认图片" });
    await user.click(within(preview).getByRole("button", { name: "开始分析" }));

    const resultDialog = await screen.findByRole("dialog", { name: "识别结果" });
    expect(within(resultDialog).getByRole("heading", { level: 1, name: "日式豚骨拉面" })).toBeInTheDocument();
    expect(screen.queryByRole("dialog", { name: "确认图片" })).not.toBeInTheDocument();

    const analyzeCall = fetchSpy.mock.calls.find(([url]) => String(url).endsWith("/api/analyze"));
    expect(analyzeCall).toBeDefined();
    const body = JSON.parse(String(analyzeCall?.[1]?.body)) as {
      images: string[];
      context: { targetLanguage: string; location: Record<string, unknown> };
    };
    expect(body.images).toEqual([COMPRESSED_URL]);
    expect(body.context.targetLanguage).toBe("zh-CN");
    expect(JSON.stringify(body.context.location)).not.toMatch(/latitude|longitude/);
    const analyzeHeaders = (analyzeCall?.[1]?.headers ?? {}) as Record<string, string>;
    expect(analyzeHeaders["x-gemini-api-key"]).toBe(TEST_KEY);
    expect(String(analyzeCall?.[1]?.body)).not.toContain(TEST_KEY);

    await waitFor(async () => {
      expect(await listHistory()).toHaveLength(1);
    });
    expect(fetchSpy.mock.calls.some(([url]) => String(url).endsWith("/api/config"))).toBe(true);

    await user.click(within(resultDialog).getByRole("button", { name: "返回" }));
    expect(screen.getByRole("heading", { name: "最近识别" })).toBeInTheDocument();
    expect(screen.getByText("共 1 条 · 仅保存在本机")).toBeInTheDocument();

    await user.click(screen.getByRole("button", { name: "设置" }));
    expect(await screen.findByText(/当前在本机保存了 1 条识别记录/)).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "清除历史记录" }));
    const confirm = screen.getByRole("alertdialog", { name: "确认清除历史记录" });
    await user.click(within(confirm).getByRole("button", { name: "确认清除" }));
    expect(await screen.findByText("历史记录已清除。")).toBeInTheDocument();
    expect(await listHistory()).toEqual([]);

    await user.click(screen.getByRole("button", { name: "翻译" }));
    expect(screen.queryByRole("heading", { name: "最近识别" })).not.toBeInTheDocument();
    expect(screen.getByRole("heading", { level: 1, name: "Look & Understand" })).toBeInTheDocument();
    expect(document.body.style.overflow).toBe("");
  });

  it("applies the saved 字体大小 setting to the result overlay", async () => {
    const user = userEvent.setup();
    mockApi();
    await saveHistoryEntry(makeEntry({ id: "saved-font", createdAt: Date.now() - 2_000, title: "浅草寺御守" }));
    render(<App />);

    await user.click(screen.getByRole("button", { name: "设置" }));
    const fontGroup = within(screen.getByRole("radiogroup", { name: "AI 回复字体大小" }));
    await user.click(fontGroup.getByRole("radio", { name: /特大/ }));
    expect(screen.getByLabelText("字号预览")).toHaveAttribute("data-size", "xlarge");

    await user.click(screen.getByRole("button", { name: "翻译" }));
    await user.click(await screen.findByRole("button", { name: /浅草寺御守/ }));
    expect(screen.getByRole("dialog", { name: "识别结果" })).toHaveAttribute("data-font-size", "xlarge");
  });

  it("closes the result overlay and opens Settings from a missing-key follow-up error", async () => {
    const user = userEvent.setup();
    mockApi();
    await saveHistoryEntry(makeEntry({ id: "saved-no-key", createdAt: Date.now() - 2_000, title: "浅草寺御守" }));
    render(<App />);

    await user.click(await screen.findByRole("button", { name: /浅草寺御守/ }));
    const dialog = screen.getByRole("dialog", { name: "识别结果" });
    await user.click(within(dialog).getByRole("button", { name: "汤底是怎么做的？" }));

    const alert = await within(dialog).findByRole("alert");
    expect(alert).toHaveTextContent("尚未设置 Gemini API 密钥");
    await user.click(within(alert).getByRole("button", { name: "前往设置" }));

    expect(screen.queryByRole("dialog", { name: "识别结果" })).not.toBeInTheDocument();
    expect(screen.getByRole("heading", { level: 1, name: "设置" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "设置" })).toHaveAttribute("aria-current", "page");
    expect(document.body.style.overflow).toBe("");
  });
});
