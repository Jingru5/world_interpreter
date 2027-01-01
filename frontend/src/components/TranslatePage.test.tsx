import { DEFAULT_PUBLIC_CONFIG, type AnalysisResult, type ApiMeta, type PublicConfig } from "@look-understand/shared";
import { act, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { I18nProvider } from "../i18n";
import { ApiClientError, analyzeImage } from "../lib/api";
import type { HistoryEntry } from "../lib/history";
import { compressImage, createThumbnail, type CompressedImage } from "../lib/image/compress";
import { AI_STUDIO_RATE_LIMIT_URL, USAGE_STORAGE_KEY, recordAiRequest } from "../lib/usage";
import { makeAnalysisResult, makeContext, makeEntry } from "../test/fixtures";
import { TranslatePage } from "./TranslatePage";

vi.mock("../lib/api", async (importOriginal) => {
  const actual = await importOriginal<typeof import("../lib/api")>();
  return { ...actual, analyzeImage: vi.fn() };
});

vi.mock("../lib/image/compress", async (importOriginal) => {
  const actual = await importOriginal<typeof import("../lib/image/compress")>();
  return { ...actual, compressImage: vi.fn(), createThumbnail: vi.fn(), captureVideoFrame: vi.fn() };
});

const analyzeMock = vi.mocked(analyzeImage);
const compressMock = vi.mocked(compressImage);
const thumbnailMock = vi.mocked(createThumbnail);

const COMPRESSED_URL = "data:image/jpeg;base64,COMPRESSED";
const THUMB_URL = "data:image/jpeg;base64,THUMB";
const TEST_KEY = "AIzaSyTestKey_0123456789abcdef";
const compressedFixture: CompressedImage = {
  dataUrl: COMPRESSED_URL,
  blob: new Blob(["jpeg"], { type: "image/jpeg" }),
  width: 1280,
  height: 960,
  byteLength: 4,
};

function deferred<T>() {
  let resolve!: (value: T) => void;
  let reject!: (reason?: unknown) => void;
  const promise = new Promise<T>((res, rej) => {
    resolve = res;
    reject = rej;
  });
  return { promise, resolve, reject };
}

function renderPage(
  options: {
    config?: Partial<PublicConfig>;
    history?: HistoryEntry[];
    apiKey?: string;
    onOpenSettings?: () => void;
    language?: string;
    targetLanguage?: string;
    onLanguageChange?: (language: string) => void;
  } = {},
) {
  const config: PublicConfig = {
    ...DEFAULT_PUBLIC_CONFIG,
    ...options.config,
    image: { ...DEFAULT_PUBLIC_CONFIG.image, ...(options.config?.image ?? {}) },
  };
  const getContext = vi.fn(() => makeContext());
  const onSelectEntry = vi.fn();
  const onAnalyzed = vi.fn();
  const onOpenSettings = options.onOpenSettings ?? vi.fn();
  const apiKey = options.apiKey ?? TEST_KEY;
  const page = (
    <TranslatePage
      config={config}
      apiKey={apiKey}
      getContext={getContext}
      history={options.history ?? []}
      onSelectEntry={onSelectEntry}
      onAnalyzed={onAnalyzed}
      onOpenSettings={onOpenSettings}
      targetLanguage={options.targetLanguage}
      onLanguageChange={options.onLanguageChange}
    />
  );
  render(options.language ? <I18nProvider language={options.language}>{page}</I18nProvider> : page);
  return { config, apiKey, getContext, onSelectEntry, onAnalyzed, onOpenSettings };
}

function fileInput(): HTMLInputElement {
  return screen.getByLabelText("选择要识别的照片") as HTMLInputElement;
}

async function uploadFile(user: ReturnType<typeof userEvent.setup>, file: File) {
  await user.upload(fileInput(), file);
}

function imageFile(name = "menu.jpg", type = "image/jpeg", content = "fake-image-bytes"): File {
  return new File([content], name, { type });
}

beforeEach(() => {
  document.body.style.overflow = "";
  analyzeMock.mockReset();
  compressMock.mockReset();
  thumbnailMock.mockReset();
  compressMock.mockResolvedValue(compressedFixture);
  thumbnailMock.mockResolvedValue({ dataUrl: THUMB_URL, width: 320, height: 240 });
});

describe("TranslatePage landing", () => {
  it("renders the brand, tagline, viewfinder capture button, upload action and no history section when empty", () => {
    renderPage();

    expect(screen.getByRole("heading", { level: 1, name: "Look & Understand" })).toBeInTheDocument();
    expect(screen.getByText("看见什么，就理解什么。")).toBeInTheDocument();
    const hero = screen.getByRole("region", { name: "取景示意" });
    const captureButton = within(hero).getByRole("button", { name: /对准 · 拍摄 · 理解/ });
    expect(captureButton).toHaveTextContent("点击打开相机");
    // The viewfinder itself is the only camera trigger; there is no separate 拍照 button.
    expect(screen.queryByRole("button", { name: "拍照" })).not.toBeInTheDocument();
    expect(screen.getByRole("button", { name: "上传照片" })).toBeInTheDocument();
    expect(screen.queryByRole("heading", { name: "最近识别" })).not.toBeInTheDocument();

    const steps = screen.getByRole("list", { name: "使用步骤" });
    expect(within(steps).getAllByRole("listitem")).toHaveLength(3);
    expect(screen.getByText(/AI 生成内容可能存在误差/)).toBeInTheDocument();

    const input = fileInput();
    expect(input.type).toBe("file");
    expect(input.accept).toBe("image/*");
    expect(screen.queryByText(/尚未设置 Gemini API 密钥/)).not.toBeInTheDocument();
  });

  it("shows a key setup banner with a settings shortcut when no key is saved", async () => {
    const user = userEvent.setup();
    const { onOpenSettings } = renderPage({ apiKey: "" });

    expect(screen.getByText(/尚未设置 Gemini API 密钥，暂时无法分析图片/)).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "前往设置" }));
    expect(onOpenSettings).toHaveBeenCalledTimes(1);
  });

  it("omits the settings shortcut from the banner when no handler is provided", () => {
    render(
      <TranslatePage
        config={DEFAULT_PUBLIC_CONFIG}
        apiKey=""
        getContext={vi.fn(() => makeContext())}
        history={[]}
        onSelectEntry={vi.fn()}
        onAnalyzed={vi.fn()}
      />,
    );
    expect(screen.getByText(/尚未设置 Gemini API 密钥，暂时无法分析图片/)).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "前往设置" })).not.toBeInTheDocument();
  });

  it("lists only the three most recent entries and opens the selected one", async () => {
    const user = userEvent.setup();
    const now = Date.now();
    const entries = [
      makeEntry({ id: "h1", title: "最新记录", createdAt: now - 20_000 }),
      makeEntry({ id: "h2", title: "第二条记录", createdAt: now - 5 * 60_000 }),
      makeEntry({ id: "h3", title: "第三条记录", createdAt: now - 2 * 60 * 60_000 }),
      makeEntry({ id: "h4", title: "最旧记录", createdAt: now - 3 * 24 * 60 * 60_000 }),
    ];
    const { onSelectEntry } = renderPage({ history: entries });

    expect(screen.getByRole("heading", { name: "最近识别" })).toBeInTheDocument();
    expect(screen.getByText("共 4 条 · 仅保存在本机")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: /最新记录/ })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: /第二条记录/ })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: /第三条记录/ })).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /最旧记录/ })).not.toBeInTheDocument();
    expect(screen.getByText("刚刚")).toBeInTheDocument();

    await user.click(screen.getByRole("button", { name: /第二条记录/ }));
    expect(onSelectEntry).toHaveBeenCalledTimes(1);
    expect(onSelectEntry).toHaveBeenCalledWith(entries[1]);
  });

  it("shows history entries right after an analysis exists", () => {
    renderPage({ history: [makeEntry({ id: "only", title: "唯一记录" })] });
    expect(screen.getByRole("heading", { name: "最近识别" })).toBeInTheDocument();
    expect(screen.getByText("共 1 条 · 仅保存在本机")).toBeInTheDocument();
  });

  it("opens the camera overlay from the viewfinder button and returns to the landing screen when closed", async () => {
    const user = userEvent.setup();
    renderPage();
    await user.click(screen.getByRole("button", { name: /对准 · 拍摄 · 理解/ }));
    expect(await screen.findByRole("dialog", { name: "拍照" })).toBeInTheDocument();
    // jsdom has no camera; the overlay explains the situation and offers a way back.
    expect(await screen.findByText(/当前浏览器无法使用相机|没有找到可用的相机|相机权限被拒绝|无法打开相机/)).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "返回" }));
    expect(screen.queryByRole("dialog", { name: "拍照" })).not.toBeInTheDocument();
  });

  it("shows the approximate local usage card with the official AI Studio link and disclaimer", () => {
    const now = new Date();
    recordAiRequest({ storage: window.localStorage, now });
    recordAiRequest({ storage: window.localStorage, now });
    recordAiRequest({ storage: window.localStorage, now });
    renderPage();

    const card = screen.getByRole("region", { name: "今日 AI 用量 · 本机估算" });
    expect(within(card).getByText(/本浏览器今日已使用/)).toHaveTextContent("本浏览器今日已使用 3 次");
    expect(within(card).getByText(/仅粗略统计本浏览器发起的图片分析、追问与沟通卡翻译/)).toBeInTheDocument();
    expect(within(card).getByText(/仅供参考，不代表 Google 剩余额度/)).toBeInTheDocument();
    expect(within(card).getByText(/实际配额以 Google AI Studio 为准/)).toBeInTheDocument();
    expect(within(card).getByText(/太平洋时间午夜重置/)).toBeInTheDocument();

    const link = within(card).getByRole("link", { name: "查看 Google AI Studio 配额" });
    expect(link).toHaveAttribute("href", AI_STUDIO_RATE_LIMIT_URL);
    expect(link).toHaveAttribute("target", "_blank");
    expect(link).toHaveAttribute("rel", "noopener noreferrer");
  });

  it("resets the displayed count when stored usage is from a previous day", () => {
    window.localStorage.setItem(USAGE_STORAGE_KEY, JSON.stringify({ day: "2000-01-01", count: 42 }));
    renderPage();

    expect(screen.getByText(/本浏览器今日已使用/)).toHaveTextContent("本浏览器今日已使用 0 次");
  });

  it("offers the shared language selector in the header and reports changes", async () => {
    const user = userEvent.setup();
    const onLanguageChange = vi.fn();
    renderPage({ targetLanguage: "zh-CN", onLanguageChange });

    const select = screen.getByLabelText("应用与翻译语言") as HTMLSelectElement;
    expect(select.value).toBe("zh-CN");
    expect(within(select).getByRole("option", { name: "简体中文" })).toBeInTheDocument();
    expect(within(select).getByRole("option", { name: "English" })).toBeInTheDocument();

    await user.selectOptions(select, "en");
    expect(onLanguageChange).toHaveBeenCalledWith("en");
  });

  it("renders the landing and usage card in English when the UI language is en", () => {
    renderPage({ language: "en", targetLanguage: "en", onLanguageChange: vi.fn() });

    expect(screen.getByText("See it. Understand it.")).toBeInTheDocument();
    expect(screen.getByRole("region", { name: "Viewfinder preview" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Upload photo" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: /Aim · Shoot · Understand/ })).toHaveTextContent(
      "Tap to open camera",
    );
    expect(screen.getByLabelText("Choose a photo to analyze")).toBeInTheDocument();
    expect(screen.getByRole("list", { name: "How it works" })).toBeInTheDocument();
    expect(screen.getByText("Take or upload a photo")).toBeInTheDocument();
    expect(screen.getByRole("region", { name: "Today's AI usage · local estimate" })).toBeInTheDocument();
    expect(screen.getByText(/Used today in this browser:/)).toHaveTextContent("Used today in this browser: 0 times");
    expect(screen.getByText(/AI-generated content may contain errors/)).toBeInTheDocument();
    const select = screen.getByLabelText("App & translation language") as HTMLSelectElement;
    expect(select.value).toBe("en");
  });

  it("uses the singular time unit for a single request in English", () => {
    recordAiRequest({ storage: window.localStorage, now: new Date() });
    renderPage({ language: "en", targetLanguage: "en" });

    expect(screen.getByText(/Used today in this browser:/)).toHaveTextContent("Used today in this browser: 1 time");
  });
});

describe("TranslatePage upload validation and preview", () => {
  it("rejects non-image files with a Chinese notice and no preview", async () => {
    // Disable the accept filter so the file reaches our own validation (some browsers ignore `accept`).
    const user = userEvent.setup({ applyAccept: false });
    renderPage();
    await uploadFile(user, new File(["hello"], "notes.txt", { type: "text/plain" }));

    expect(await screen.findByRole("alert")).toHaveTextContent("请选择 JPG、PNG 或 WebP 格式的图片。");
    expect(screen.queryByRole("dialog", { name: "确认图片" })).not.toBeInTheDocument();
    expect(fileInput().value).toBe("");
  });

  it("rejects files above the configured upload limit", async () => {
    const user = userEvent.setup();
    renderPage({ config: { image: { ...DEFAULT_PUBLIC_CONFIG.image, maxUploadBytes: 8 } } });
    await uploadFile(user, imageFile("big.jpg", "image/jpeg", "01234567890123456789"));

    expect(await screen.findByRole("alert")).toHaveTextContent("图片文件过大（超过 1 MB），请选择较小的图片。");
    expect(screen.queryByRole("dialog", { name: "确认图片" })).not.toBeInTheDocument();
  });

  it("opens the preview sheet with the 文字增强（高清）toggle and can be dismissed", async () => {
    const user = userEvent.setup();
    renderPage();
    await uploadFile(user, imageFile("menu.jpg"));

    const dialog = await screen.findByRole("dialog", { name: "确认图片" });
    expect(within(dialog).getByRole("heading", { name: "确认图片" })).toBeInTheDocument();
    expect(within(dialog).getByRole("img", { name: "待识别的图片预览" })).toBeInTheDocument();
    expect(within(dialog).getByText("menu.jpg · 标准模式")).toBeInTheDocument();

    const toggle = within(dialog).getByRole("switch", { name: "文字增强（高清）" });
    expect(toggle).toHaveAttribute("aria-checked", "false");
    expect(within(dialog).getByText(/约 1280px/)).toBeInTheDocument();

    await user.click(toggle);
    expect(toggle).toHaveAttribute("aria-checked", "true");
    expect(within(dialog).getByText("menu.jpg · 高清模式")).toBeInTheDocument();
    expect(within(dialog).getByText(/2048px/)).toBeInTheDocument();

    expect(analyzeMock).not.toHaveBeenCalled();
    expect(compressMock).not.toHaveBeenCalled();

    await user.click(within(dialog).getByRole("button", { name: "关闭预览" }));
    expect(screen.queryByRole("dialog", { name: "确认图片" })).not.toBeInTheDocument();
    expect(screen.getByRole("heading", { level: 1, name: "Look & Understand" })).toBeInTheDocument();
  });

  it("returns to the landing screen from 重新选择", async () => {
    const user = userEvent.setup();
    renderPage();
    await uploadFile(user, imageFile("menu.jpg"));
    const dialog = await screen.findByRole("dialog", { name: "确认图片" });
    await user.click(within(dialog).getByRole("button", { name: "重新选择" }));
    expect(screen.queryByRole("dialog", { name: "确认图片" })).not.toBeInTheDocument();
    expect(analyzeMock).not.toHaveBeenCalled();
  });
});

describe("TranslatePage multi-image flow", () => {
  it("adds a second photo from the album, switches previews, and analyzes both in order", async () => {
    const user = userEvent.setup();
    const result = makeAnalysisResult();
    analyzeMock.mockResolvedValue({ result, meta: { requestId: "req-multi" } });
    const firstCompressed: CompressedImage = { ...compressedFixture, dataUrl: "data:image/jpeg;base64,ONE" };
    const secondCompressed: CompressedImage = { ...compressedFixture, dataUrl: "data:image/jpeg;base64,TWO" };
    compressMock.mockReset();
    compressMock.mockResolvedValueOnce(firstCompressed).mockResolvedValueOnce(secondCompressed);
    const { onAnalyzed } = renderPage();

    await uploadFile(user, imageFile("front.jpg", "image/jpeg", "front-bytes"));
    const dialog = await screen.findByRole("dialog", { name: "确认图片" });
    expect(within(dialog).getByRole("button", { name: "继续拍照" })).toBeInTheDocument();
    expect(within(dialog).getByRole("button", { name: "从相册添加" })).toBeInTheDocument();
    expect(within(dialog).getByText("front.jpg · 标准模式")).toBeInTheDocument();

    await user.click(within(dialog).getByRole("button", { name: "从相册添加" }));
    await uploadFile(user, imageFile("back.jpg", "image/jpeg", "back-bytes"));

    expect(within(dialog).getByText("第 2 / 2 张 · back.jpg · 标准模式")).toBeInTheDocument();
    expect(within(dialog).getByRole("button", { name: "查看第 1 张" })).toBeInTheDocument();
    expect(within(dialog).getByRole("button", { name: "查看第 2 张" })).toHaveAttribute("aria-current", "true");

    await user.click(within(dialog).getByRole("button", { name: "查看第 1 张" }));
    expect(within(dialog).getByText("第 1 / 2 张 · front.jpg · 标准模式")).toBeInTheDocument();

    await user.click(within(dialog).getByRole("button", { name: "开始分析（2 张）" }));

    await waitFor(() => expect(onAnalyzed).toHaveBeenCalledTimes(1));
    expect(compressMock).toHaveBeenCalledTimes(2);
    expect((compressMock.mock.calls[0]?.[0] as File).name).toBe("front.jpg");
    expect((compressMock.mock.calls[1]?.[0] as File).name).toBe("back.jpg");
    expect(thumbnailMock).toHaveBeenCalledTimes(1);
    expect(thumbnailMock).toHaveBeenCalledWith(firstCompressed.blob, 320, 0.72);
    expect(analyzeMock).toHaveBeenCalledWith(
      {
        images: ["data:image/jpeg;base64,ONE", "data:image/jpeg;base64,TWO"],
        context: makeContext(),
      },
      { apiKey: TEST_KEY },
    );
    const entry = onAnalyzed.mock.calls[0]?.[0] as HistoryEntry;
    expect(entry.imageDataUrl).toBe("data:image/jpeg;base64,ONE");
    expect(entry.imageDataUrls).toEqual(["data:image/jpeg;base64,ONE", "data:image/jpeg;base64,TWO"]);
    expect(entry.thumbnailDataUrl).toBe(THUMB_URL);
  });

  it("enforces the configured photo limit and lets the user delete the active photo", async () => {
    const user = userEvent.setup();
    renderPage({ config: { maxImages: 2 } });

    await uploadFile(user, imageFile("one.jpg"));
    const dialog = await screen.findByRole("dialog", { name: "确认图片" });
    await user.click(within(dialog).getByRole("button", { name: "从相册添加" }));
    await uploadFile(user, imageFile("two.jpg"));

    expect(within(dialog).getByText("已达到最多 2 张照片")).toBeInTheDocument();
    expect(within(dialog).queryByRole("button", { name: "继续拍照" })).not.toBeInTheDocument();
    expect(within(dialog).queryByRole("button", { name: "从相册添加" })).not.toBeInTheDocument();

    await user.click(within(dialog).getByRole("button", { name: "删除这张照片" }));
    expect(within(dialog).getByText("one.jpg · 标准模式")).toBeInTheDocument();
    expect(within(dialog).getByRole("button", { name: "开始分析" })).toBeInTheDocument();
    expect(within(dialog).getByRole("button", { name: "继续拍照" })).toBeInTheDocument();
  });

  it("opens the camera to add another photo and returns to the preview on close", async () => {
    const user = userEvent.setup();
    renderPage();

    await uploadFile(user, imageFile("front.jpg"));
    const preview = await screen.findByRole("dialog", { name: "确认图片" });
    await user.click(within(preview).getByRole("button", { name: "继续拍照" }));

    expect(screen.getByRole("dialog", { name: "拍照" })).toBeInTheDocument();
    expect(screen.queryByRole("dialog", { name: "确认图片" })).not.toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "返回" }));

    const restored = await screen.findByRole("dialog", { name: "确认图片" });
    expect(within(restored).getByText("front.jpg · 标准模式")).toBeInTheDocument();
    expect(analyzeMock).not.toHaveBeenCalled();
  });
});

describe("TranslatePage analysis flow", () => {
  it("runs upload → preview → analyzing → onAnalyzed in high-detail mode", async () => {
    const user = userEvent.setup();
    const compressDeferred = deferred<CompressedImage>();
    const analyzeDeferred = deferred<{ result: AnalysisResult; meta?: ApiMeta }>();
    compressMock.mockReturnValue(compressDeferred.promise);
    analyzeMock.mockReturnValue(analyzeDeferred.promise);
    const result = makeAnalysisResult();
    const { config, getContext, onAnalyzed } = renderPage();

    await uploadFile(user, imageFile("menu.jpg"));
    const preview = await screen.findByRole("dialog", { name: "确认图片" });
    await user.click(within(preview).getByRole("switch", { name: "文字增强（高清）" }));
    await user.click(within(preview).getByRole("button", { name: "开始分析" }));

    const analyzing = screen.getByRole("dialog", { name: "正在分析" });
    expect(within(analyzing).getByText("正在处理图片…")).toBeInTheDocument();
    expect(within(analyzing).getByRole("img", { name: "正在分析的图片" })).toBeInTheDocument();
    expect(document.body.style.overflow).toBe("hidden");
    expect(compressMock).toHaveBeenCalledTimes(1);
    expect(compressMock).toHaveBeenCalledWith(expect.any(Blob), {
      policy: config.image,
      highDetail: true,
      maxBytes: config.maxImageBytes,
    });
    expect((compressMock.mock.calls[0]?.[0] as File).type).toBe("image/jpeg");
    expect(analyzeMock).not.toHaveBeenCalled();

    await act(async () => {
      compressDeferred.resolve(compressedFixture);
    });

    await waitFor(() => expect(analyzeMock).toHaveBeenCalledTimes(1));
    expect(thumbnailMock).toHaveBeenCalledWith(compressedFixture.blob, 320, 0.72);
    expect(analyzeMock).toHaveBeenCalledWith(
      { images: [COMPRESSED_URL], context: makeContext() },
      { apiKey: TEST_KEY },
    );
    expect(getContext).toHaveBeenCalled();
    expect(screen.getByRole("dialog", { name: "正在分析" })).toBeInTheDocument();
    expect(screen.getByText("正在观察画面…")).toBeInTheDocument();
    expect(screen.getByText("通常需要 10–30 秒，复杂图片可能更久，请保持页面开启")).toBeInTheDocument();
    expect(onAnalyzed).not.toHaveBeenCalled();

    await act(async () => {
      analyzeDeferred.resolve({ result, meta: { requestId: "req-1" } });
    });

    expect(onAnalyzed).toHaveBeenCalledTimes(1);
    const entry = onAnalyzed.mock.calls[0]?.[0] as HistoryEntry;
    expect(entry).toMatchObject({
      title: "日式豚骨拉面",
      scene: "restaurant",
      result,
      imageDataUrl: COMPRESSED_URL,
      thumbnailDataUrl: THUMB_URL,
    });
    expect(typeof entry.id).toBe("string");
    expect(entry.id.length).toBeGreaterThan(0);
    expect(entry.createdAt).toBeGreaterThan(0);
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
    expect(document.body.style.overflow).toBe("");
  });

  it("uses standard mode (1280px target) when 文字增强 is off", async () => {
    const user = userEvent.setup();
    const result = makeAnalysisResult({ title: "街边标识", scene: "sign" });
    analyzeMock.mockResolvedValue({ result, meta: { requestId: "req-std" } });
    const { config, onAnalyzed } = renderPage();

    await uploadFile(user, imageFile("sign.png", "image/png"));
    const preview = await screen.findByRole("dialog", { name: "确认图片" });
    expect(within(preview).getByText("sign.png · 标准模式")).toBeInTheDocument();
    await user.click(within(preview).getByRole("button", { name: "开始分析" }));

    await waitFor(() => expect(onAnalyzed).toHaveBeenCalledTimes(1));
    expect(compressMock).toHaveBeenCalledWith(expect.any(Blob), {
      policy: config.image,
      highDetail: false,
      maxBytes: config.maxImageBytes,
    });
    const entry = onAnalyzed.mock.calls[0]?.[0] as HistoryEntry;
    expect(entry.title).toBe("街边标识");
    expect(entry.scene).toBe("sign");
  });

  it("increments the local daily usage counter after a successful analysis", async () => {
    const user = userEvent.setup();
    analyzeMock.mockResolvedValue({ result: makeAnalysisResult(), meta: { requestId: "req-usage" } });
    renderPage();
    expect(screen.getByText(/本浏览器今日已使用/)).toHaveTextContent("本浏览器今日已使用 0 次");

    await uploadFile(user, imageFile());
    await user.click(await screen.findByRole("button", { name: "开始分析" }));

    await waitFor(() =>
      expect(screen.getByText(/本浏览器今日已使用/)).toHaveTextContent("本浏览器今日已使用 1 次"),
    );
    const stored = JSON.parse(window.localStorage.getItem(USAGE_STORAGE_KEY) ?? "{}") as { count?: number };
    expect(stored.count).toBe(1);
  });

  it("still delivers the result when thumbnail generation fails", async () => {
    const user = userEvent.setup();
    thumbnailMock.mockRejectedValue(new Error("thumbnail failed"));
    const result = makeAnalysisResult();
    analyzeMock.mockResolvedValue({ result });
    const { onAnalyzed } = renderPage();

    await uploadFile(user, imageFile());
    await user.click(await screen.findByRole("button", { name: "开始分析" }));

    await waitFor(() => expect(onAnalyzed).toHaveBeenCalledTimes(1));
    const entry = onAnalyzed.mock.calls[0]?.[0] as HistoryEntry;
    expect(entry.result).toEqual(result);
    expect(entry.imageDataUrl).toBe(COMPRESSED_URL);
    expect("thumbnailDataUrl" in entry).toBe(false);
  });

  it("ignores a late response after the user cancels the analysis", async () => {
    const user = userEvent.setup();
    const analyzeDeferred = deferred<{ result: AnalysisResult; meta?: ApiMeta }>();
    analyzeMock.mockReturnValue(analyzeDeferred.promise);
    const { onAnalyzed } = renderPage();

    await uploadFile(user, imageFile());
    await user.click(await screen.findByRole("button", { name: "开始分析" }));
    await waitFor(() => expect(analyzeMock).toHaveBeenCalledTimes(1));

    await user.click(screen.getByRole("button", { name: "取消" }));
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
    expect(document.body.style.overflow).toBe("");

    await act(async () => {
      analyzeDeferred.resolve({ result: makeAnalysisResult(), meta: { requestId: "late" } });
    });
    expect(onAnalyzed).not.toHaveBeenCalled();
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
  });
});

describe("TranslatePage error handling", () => {
  it("shows a retryable error and retries without recompressing", async () => {
    const user = userEvent.setup();
    const result = makeAnalysisResult();
    analyzeMock
      .mockRejectedValueOnce(new ApiClientError("AI_UNAVAILABLE", "AI 服务暂时不可用，请稍后重试。", { status: 502 }))
      .mockResolvedValueOnce({ result, meta: { requestId: "req-retry" } });
    const { onAnalyzed } = renderPage();

    await uploadFile(user, imageFile());
    await user.click(await screen.findByRole("button", { name: "开始分析" }));

    const failure = await screen.findByRole("dialog", { name: "分析失败" });
    expect(within(failure).getByRole("heading", { name: "分析没有完成" })).toBeInTheDocument();
    expect(within(failure).getByText("AI 服务暂时不可用，请稍后重试。")).toBeInTheDocument();
    expect(onAnalyzed).not.toHaveBeenCalled();
    expect(compressMock).toHaveBeenCalledTimes(1);
    expect(thumbnailMock).toHaveBeenCalledTimes(1);

    await user.click(within(failure).getByRole("button", { name: "重试" }));
    await waitFor(() => expect(onAnalyzed).toHaveBeenCalledTimes(1));
    expect(analyzeMock).toHaveBeenCalledTimes(2);
    expect(compressMock).toHaveBeenCalledTimes(1);
    expect(thumbnailMock).toHaveBeenCalledTimes(1);
    expect(analyzeMock).toHaveBeenLastCalledWith(
      { images: [COMPRESSED_URL], context: makeContext() },
      { apiKey: TEST_KEY },
    );
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
  });

  it("shows a helpful hint when AI analysis times out", async () => {
    const user = userEvent.setup();
    analyzeMock.mockRejectedValueOnce(
      new ApiClientError("AI_TIMEOUT", "AI 响应超时了，请稍后重试。", { status: 504 }),
    );
    renderPage();

    await uploadFile(user, imageFile());
    await user.click(await screen.findByRole("button", { name: "开始分析" }));

    const failure = await screen.findByRole("dialog", { name: "分析失败" });
    expect(within(failure).getByRole("heading", { name: "分析没有完成" })).toBeInTheDocument();
    expect(within(failure).getByText("AI 响应超时了，请稍后重试。")).toBeInTheDocument();
    expect(within(failure).getByText(/复杂图片分析时间会更长/)).toBeInTheDocument();
    expect(within(failure).getByRole("button", { name: "重试" })).toBeInTheDocument();
  });

  it("shows a key-specific error with 前往设置 when the key is rejected", async () => {
    const user = userEvent.setup();
    analyzeMock.mockRejectedValueOnce(
      new ApiClientError("API_KEY_INVALID", "API 密钥无效或无权使用 Gemini 服务，请检查密钥后重试。", { status: 401 }),
    );
    const { onOpenSettings } = renderPage();

    await uploadFile(user, imageFile());
    await user.click(await screen.findByRole("button", { name: "开始分析" }));

    const failure = await screen.findByRole("dialog", { name: "分析失败" });
    expect(within(failure).getByRole("heading", { name: "需要设置 AI 密钥" })).toBeInTheDocument();
    expect(within(failure).getByText("API 密钥无效或无权使用 Gemini 服务，请检查密钥后重试。")).toBeInTheDocument();
    expect(within(failure).getByText("请前往「设置 → AI 密钥」检查密钥后重试。")).toBeInTheDocument();
    expect(within(failure).queryByRole("button", { name: "重试" })).not.toBeInTheDocument();

    await user.click(within(failure).getByRole("button", { name: "前往设置" }));
    expect(onOpenSettings).toHaveBeenCalledTimes(1);
  });

  it("passes the saved key through when a missing key error comes back from the API", async () => {
    const user = userEvent.setup();
    analyzeMock.mockRejectedValueOnce(
      new ApiClientError("API_KEY_REQUIRED", "尚未设置 Gemini API 密钥，请先在「设置 → AI 密钥」中填写。", { status: 401 }),
    );
    const { onOpenSettings } = renderPage({ apiKey: "" });

    await uploadFile(user, imageFile());
    await user.click(await screen.findByRole("button", { name: "开始分析" }));

    const failure = await screen.findByRole("dialog", { name: "分析失败" });
    expect(analyzeMock).toHaveBeenCalledWith(
      { images: [COMPRESSED_URL], context: makeContext() },
      { apiKey: "" },
    );
    expect(within(failure).getByRole("heading", { name: "需要设置 AI 密钥" })).toBeInTheDocument();
    expect(screen.getByText(/本浏览器今日已使用/)).toHaveTextContent("本浏览器今日已使用 0 次");
    await user.click(within(failure).getByRole("button", { name: "前往设置" }));
    expect(onOpenSettings).toHaveBeenCalledTimes(1);
  });

  it("records the daily quota notice and shows it on the landing page after a 429", async () => {
    const user = userEvent.setup();
    const dailyMessage =
      "你的 Gemini 密钥今日额度已用完，请等待配额重置，或在 Google AI Studio 检查套餐与账单设置。";
    analyzeMock.mockRejectedValueOnce(new ApiClientError("QUOTA_EXCEEDED", dailyMessage, { status: 429 }));
    renderPage();

    await uploadFile(user, imageFile());
    await user.click(await screen.findByRole("button", { name: "开始分析" }));

    const failure = await screen.findByRole("dialog", { name: "分析失败" });
    expect(within(failure).getByText(dailyMessage)).toBeInTheDocument();
    await user.click(within(failure).getByRole("button", { name: "换一张" }));

    expect(screen.getByText(/本浏览器今日已使用/)).toHaveTextContent("本浏览器今日已使用 1 次");
    const notice = screen.getByRole("status");
    expect(notice).toHaveTextContent("上次请求提示：今日额度可能已用完");
    expect(notice).toHaveTextContent("太平洋时间午夜");
  });

  it("shows the wait hint with a retry when rate limited", async () => {
    const user = userEvent.setup();
    analyzeMock.mockRejectedValueOnce(
      new ApiClientError("RATE_LIMITED", "操作太频繁了，请稍等片刻再试。", { status: 429, retryAfterSeconds: 45 }),
    );
    renderPage();

    await uploadFile(user, imageFile());
    await user.click(await screen.findByRole("button", { name: "开始分析" }));

    const failure = await screen.findByRole("dialog", { name: "分析失败" });
    expect(within(failure).getByText("请约 45 秒 后重试。")).toBeInTheDocument();
    expect(within(failure).getByRole("button", { name: "重试" })).toBeInTheDocument();
  });

  it("treats unclear images as non-retryable and lets the user start over", async () => {
    const user = userEvent.setup();
    analyzeMock.mockRejectedValue(
      new ApiClientError("IMAGE_UNCLEAR", "这张图片不够清晰，无法可靠识别。", { status: 422 }),
    );
    renderPage();

    await uploadFile(user, imageFile());
    await user.click(await screen.findByRole("button", { name: "开始分析" }));

    const failure = await screen.findByRole("dialog", { name: "分析失败" });
    expect(within(failure).getByRole("heading", { name: "这张图片无法可靠解读" })).toBeInTheDocument();
    expect(within(failure).getByText("这张图片不够清晰，无法可靠识别。")).toBeInTheDocument();
    expect(within(failure).getByText("也可以选择“换一张”重新拍摄。")).toBeInTheDocument();
    expect(within(failure).queryByRole("button", { name: "重试" })).not.toBeInTheDocument();

    await user.click(within(failure).getByRole("button", { name: "换一张" }));
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
    expect(screen.getByRole("heading", { level: 1, name: "Look & Understand" })).toBeInTheDocument();
  });

  it("handles compression failures without calling the API", async () => {
    const user = userEvent.setup();
    compressMock.mockRejectedValue(new Error("decode failed"));
    renderPage();

    await uploadFile(user, imageFile());
    await user.click(await screen.findByRole("button", { name: "开始分析" }));

    const failure = await screen.findByRole("dialog", { name: "分析失败" });
    expect(
      within(failure).getByText("无法读取这张图片，请换一张 JPG、PNG 或 WebP 格式的照片。"),
    ).toBeInTheDocument();
    expect(within(failure).queryByRole("button", { name: "重试" })).not.toBeInTheDocument();
    expect(analyzeMock).not.toHaveBeenCalled();
    expect(thumbnailMock).not.toHaveBeenCalled();

    await user.click(within(failure).getByRole("button", { name: "换一张" }));
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
  });
});
