import { DEFAULT_PUBLIC_CONFIG, type FollowupResult, type PublicConfig, type UserContext } from "@look-understand/shared";
import { fireEvent, render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { I18nProvider } from "../i18n";
import { ApiClientError, askFollowup } from "../lib/api";
import type { HistoryEntry } from "../lib/history";
import type { ResponseFontSize } from "../lib/settings";
import { loadDailyUsage } from "../lib/usage";
import { makeAnalysisResult, makeContext, makeEntry } from "../test/fixtures";
import { ResultView } from "./ResultView";

vi.mock("../lib/api", async (importOriginal) => {
  const actual = await importOriginal<typeof import("../lib/api")>();
  return { ...actual, askFollowup: vi.fn() };
});

const askFollowupMock = vi.mocked(askFollowup);
const askSuccess = (answer: FollowupResult) => ({ answer });
const TEST_KEY = "AIzaSyTestKey_0123456789abcdef";

function deferred<T>() {
  let resolve!: (value: T) => void;
  let reject!: (reason?: unknown) => void;
  const promise = new Promise<T>((res, rej) => {
    resolve = res;
    reject = rej;
  });
  return { promise, resolve, reject };
}

function renderResult(
  options: {
    entry?: HistoryEntry;
    config?: Partial<PublicConfig>;
    onClose?: () => void;
    getContext?: () => UserContext;
    apiKey?: string;
    fontSize?: ResponseFontSize;
    onOpenSettings?: () => void;
    language?: string;
  } = {},
) {
  const onClose = options.onClose ?? vi.fn();
  const getContext = options.getContext ?? vi.fn(() => makeContext());
  const entry = options.entry ?? makeEntry();
  const config: PublicConfig = { ...DEFAULT_PUBLIC_CONFIG, ...options.config };
  const apiKey = options.apiKey ?? TEST_KEY;
  const fontSize = options.fontSize ?? "normal";
  const onOpenSettings = options.onOpenSettings ?? vi.fn();
  const view = (
    <ResultView
      entry={entry}
      config={config}
      apiKey={apiKey}
      fontSize={fontSize}
      getContext={getContext}
      onClose={onClose}
      onOpenSettings={onOpenSettings}
    />
  );
  const rendered = render(options.language ? <I18nProvider language={options.language}>{view}</I18nProvider> : view);
  return { onClose, getContext, entry, config, apiKey, fontSize, onOpenSettings, view: rendered };
}

describe("ResultView dynamic rendering", () => {
  beforeEach(() => {
    askFollowupMock.mockReset();
  });

  it("renders the result chrome in English when the UI language is English", () => {
    renderResult({
      language: "en",
      entry: makeEntry({
        result: makeAnalysisResult({
          title: "Tonkotsu ramen",
          language: "en",
          staffCard: {
            languageCode: "ja-JP",
            languageName: "Japanese",
            greeting: "すみません、翻訳アプリを使っています。",
            greetingTranslation: "Excuse me, I'm using a translation app.",
            phrases: [{ label: "Ask about pork", text: "豚肉は入っていますか？", translation: "Does it contain pork?" }],
          },
        }),
      }),
    });

    const dialog = screen.getByRole("dialog", { name: "Result" });
    expect(within(dialog).getByRole("heading", { level: 1, name: "Tonkotsu ramen" })).toBeInTheDocument();
    expect(within(dialog).getByText("Restaurant & food")).toBeInTheDocument();
    expect(within(dialog).getByText("High confidence")).toBeInTheDocument();
    expect(within(dialog).getByText("AI confidence: about 92%")).toBeInTheDocument();
    expect(within(dialog).getByText("Bottom line")).toBeInTheDocument();
    expect(within(dialog).getByRole("list", { name: "Key points" })).toBeInTheDocument();
    expect(within(dialog).getByRole("button", { name: "Show staff/doctor (Japanese)" })).toBeInTheDocument();
    expect(within(dialog).getByRole("heading", { level: 2, name: "Cautions" })).toBeInTheDocument();
    expect(within(dialog).getByText("View original photo")).toBeInTheDocument();
    expect(within(dialog).getByRole("region", { name: "Original & translation" })).toBeInTheDocument();
    expect(within(dialog).getByRole("heading", { level: 2, name: "Details" })).toBeInTheDocument();
    expect(within(dialog).getByRole("heading", { level: 2, name: "Want to know more?" })).toBeInTheDocument();
    expect(within(dialog).getByPlaceholderText("Ask a question about this image…")).toBeInTheDocument();
    expect(within(dialog).getByRole("button", { name: "Back" })).toBeInTheDocument();
    expect(within(dialog).getByText(/Images are sent to a third-party AI service/)).toBeInTheDocument();
  });

  it("renders every part of the structured analysis", () => {
    renderResult();
    expect(screen.getByRole("dialog", { name: "识别结果" })).toBeInTheDocument();
    expect(screen.getByRole("heading", { level: 1, name: "日式豚骨拉面" })).toBeInTheDocument();
    expect(screen.getByText("一碗浓郁的猪骨汤拉面")).toBeInTheDocument();
    expect(screen.getAllByText(/餐厅美食/).length).toBeGreaterThan(0);
    expect(screen.getByText("识别把握较高")).toBeInTheDocument();
    expect(screen.getByText("AI 自评置信度约 92%")).toBeInTheDocument();

    const objects = screen.getByRole("list", { name: "画面中识别到的对象" });
    expect(within(objects).getByText("拉面")).toBeInTheDocument();
    expect(within(objects).getByText("菜单")).toBeInTheDocument();

    expect(screen.getByText("原文")).toBeInTheDocument();
    expect(screen.getByText("豚骨ラーメン")).toBeInTheDocument();
    expect(screen.getByText("译文 · 简体中文")).toBeInTheDocument();

    // Sections are rendered from data, in order, with dynamic numbering.
    const headings = screen.getAllByRole("heading", { level: 2 }).map((node) => node.textContent);
    expect(headings).toEqual(expect.arrayContaining(["这是什么", "怎么吃", "注意事项", "还想了解什么？"]));
    expect(screen.getByText("01")).toBeInTheDocument();
    expect(screen.getByText("02")).toBeInTheDocument();
    expect(screen.getByText("日式豚骨拉面，常见于日本拉面店。")).toBeInTheDocument();
    expect(screen.getByText("趁热食用，可按喜好加面。")).toBeInTheDocument();

    const warnings = screen.getByRole("complementary", { name: "注意事项" });
    expect(within(warnings).getByText("含有猪肉成分，请确认饮食禁忌。")).toBeInTheDocument();

    const chips = screen.getByRole("group", { name: "推荐追问" });
    expect(within(chips).getByRole("button", { name: "汤底是怎么做的？" })).toBeInTheDocument();
    expect(within(chips).getByRole("button", { name: "含有哪些过敏原？" })).toBeInTheDocument();

    expect(screen.getByText(DEFAULT_PUBLIC_CONFIG.aiDisclosure)).toBeInTheDocument();
    expect(screen.getByText(/医疗、用药、法律与安全相关信息请以实物说明或专业人士意见为准/)).toBeInTheDocument();
  });

  it("shows the one-sentence conclusion and key points first in large type, with details below", () => {
    renderResult();

    const conclusion = screen.getByRole("region", { name: "先看结论" });
    expect(within(conclusion).getByText("这是一碗猪骨汤拉面，汤底浓郁，建议趁热吃。")).toBeInTheDocument();
    const points = within(conclusion).getByRole("list", { name: "关键要点" });
    expect(within(points).getByText("汤底由猪骨熬制，含猪肉成分。")).toBeInTheDocument();
    expect(within(points).getByText("趁热先喝汤，可按喜好加面。")).toBeInTheDocument();

    const details = screen.getByRole("region", { name: "详细说明" });
    expect(within(details).getByText("这是一碗日式豚骨拉面，汤底由猪骨长时间熬制。")).toBeInTheDocument();
    expect(conclusion.compareDocumentPosition(details) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
  });

  it("falls back to the summary for older saved results without conclusion fields or a staff card", () => {
    const entry = makeEntry({
      result: makeAnalysisResult({ bottomLine: undefined, keyPoints: undefined, staffCard: undefined }),
    });
    renderResult({ entry });

    const conclusion = screen.getByRole("region", { name: "先看结论" });
    expect(within(conclusion).getByText("这是一碗日式豚骨拉面，汤底由猪骨长时间熬制。")).toBeInTheDocument();
    expect(within(conclusion).queryByRole("list", { name: "关键要点" })).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /给店员\/医生看/ })).not.toBeInTheDocument();
  });

  it("opens and closes the staff communication card from the conclusion card", async () => {
    const user = userEvent.setup();
    const { onClose } = renderResult();

    await user.click(screen.getByRole("button", { name: "给店员/医生看（日语）" }));
    const staffDialog = screen.getByRole("dialog", { name: "给店员看" });
    expect(within(staffDialog).getByText(/翻訳アプリを使っています/)).toBeInTheDocument();

    await user.click(within(staffDialog).getByRole("button", { name: "关闭沟通卡" }));
    expect(screen.queryByRole("dialog", { name: "给店员看" })).not.toBeInTheDocument();
    expect(screen.getByRole("dialog", { name: "识别结果" })).toBeInTheDocument();
    expect(onClose).not.toHaveBeenCalled();

    await user.click(screen.getByRole("button", { name: "给店员/医生看（日语）" }));
    fireEvent.keyDown(window, { key: "Escape" });
    expect(screen.queryByRole("dialog", { name: "给店员看" })).not.toBeInTheDocument();
    expect(onClose).not.toHaveBeenCalled();
  });

  it("shows every analyzed photo and sends all of them with follow-up questions", async () => {
    const user = userEvent.setup();
    const secondImage = "data:image/png;base64,iVBORw0KGgoAAAANSUhEUg==";
    const base = makeEntry();
    const entry = makeEntry({
      imageDataUrl: base.imageDataUrl,
      imageDataUrls: [base.imageDataUrl, secondImage],
    });
    askFollowupMock.mockResolvedValueOnce(
      askSuccess({ answer: "背面写着保质期到年底。", language: "zh-CN" }),
    );
    renderResult({ entry });

    expect(screen.getByText("查看原图（2 张）")).toBeInTheDocument();
    expect(screen.getAllByRole("img")).toHaveLength(2);

    await user.click(screen.getByRole("button", { name: "汤底是怎么做的？" }));
    expect(askFollowupMock).toHaveBeenCalledWith(
      expect.objectContaining({ images: [base.imageDataUrl, secondImage] }),
      { apiKey: TEST_KEY },
    );
    expect(await screen.findByText("背面写着保质期到年底。")).toBeInTheDocument();
  });

  it("shows uncertainty for medium and low evidence levels and offers retake for low", () => {
    const medium = makeEntry({ result: makeAnalysisResult({ evidenceLevel: "medium" }) });
    const first = renderResult({ entry: medium });
    expect(screen.getByText("部分内容为推断")).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "重新拍摄" })).not.toBeInTheDocument();
    first.view.unmount();

    const low = makeEntry({ id: "low", result: makeAnalysisResult({ evidenceLevel: "low" }) });
    const { onClose } = renderResult({ entry: low });
    expect(screen.getByText("识别不确定，仅供参考")).toBeInTheDocument();
    const notice = screen.getByRole("complementary", { name: "识别可信度提示" });
    expect(notice).toHaveTextContent("建议靠近主体、保证光线充足后重新拍摄或换一张照片。");
    fireEvent.click(within(notice).getByRole("button", { name: "重新拍摄" }));
    expect(onClose).toHaveBeenCalledTimes(1);
  });

  it("renders a generic scene with only the available fields", () => {
    const entry = makeEntry({
      id: "plain",
      title: "蓝色标牌",
      scene: "sign",
      result: makeAnalysisResult({
        scene: "sign",
        title: "蓝色标牌",
        subtitle: undefined,
        originalText: undefined,
        translation: undefined,
        detectedObjects: [],
        sections: [{ heading: "含义", content: "提示行人注意脚下。" }],
        warnings: undefined,
        followUpSuggestions: undefined,
        evidenceLevel: "medium",
        sceneConfidence: 0.6,
      }),
    });
    renderResult({ entry, config: { targetLanguages: [{ code: "zh-CN", label: "简体中文" }] } });

    expect(screen.getByRole("heading", { level: 1, name: "蓝色标牌" })).toBeInTheDocument();
    expect(screen.getByText("含义")).toBeInTheDocument();
    expect(screen.getByText("提示行人注意脚下。")).toBeInTheDocument();
    expect(screen.getByText(/标识告示/)).toBeInTheDocument();
    expect(screen.queryByText("原文")).not.toBeInTheDocument();
    expect(screen.queryByRole("complementary", { name: "注意事项" })).not.toBeInTheDocument();
    expect(screen.queryByRole("group", { name: "推荐追问" })).not.toBeInTheDocument();
    expect(screen.queryByRole("list", { name: "画面中识别到的对象" })).not.toBeInTheDocument();
    expect(screen.getByText("01")).toBeInTheDocument();
  });

  it("marks the dialog with the chosen reading font size without changing content", () => {
    const first = renderResult();
    expect(screen.getByRole("dialog", { name: "识别结果" })).toHaveAttribute("data-font-size", "normal");
    first.view.unmount();

    for (const size of ["large", "xlarge"] as const) {
      const view = renderResult({ fontSize: size });
      const dialog = screen.getByRole("dialog", { name: "识别结果" });
      expect(dialog).toHaveAttribute("data-font-size", size);
      expect(within(dialog).getByText("这是一碗日式豚骨拉面，汤底由猪骨长时间熬制。")).toBeInTheDocument();
      view.view.unmount();
    }
  });

  it("closes via the back button and Escape, and locks body scroll while open", async () => {
    const user = userEvent.setup();
    document.body.style.overflow = "auto";
    const { onClose, view } = renderResult();
    expect(document.body.style.overflow).toBe("hidden");

    await user.click(screen.getByRole("button", { name: "返回" }));
    expect(onClose).toHaveBeenCalledTimes(1);

    fireEvent.keyDown(window, { key: "Escape" });
    expect(onClose).toHaveBeenCalledTimes(2);

    fireEvent.keyDown(window, { key: "Enter" });
    expect(onClose).toHaveBeenCalledTimes(2);

    view.unmount();
    expect(document.body.style.overflow).toBe("auto");
    document.body.style.overflow = "";
  });
});

describe("ResultView follow-up questions", () => {
  beforeEach(() => {
    askFollowupMock.mockReset();
  });

  it("asks a suggested question, shows a pending state, then renders the answer and new suggestions", async () => {
    const user = userEvent.setup();
    const pending = deferred<{ answer: FollowupResult }>();
    askFollowupMock.mockReturnValue(pending.promise);
    const getContext = vi.fn(() => makeContext());
    const { entry } = renderResult({ getContext });

    await user.click(screen.getByRole("button", { name: "汤底是怎么做的？" }));

    expect(askFollowupMock).toHaveBeenCalledTimes(1);
    expect(askFollowupMock).toHaveBeenCalledWith(
      {
        images: [entry.imageDataUrl],
        previousResult: entry.result,
        question: "汤底是怎么做的？",
        context: makeContext(),
      },
      { apiKey: TEST_KEY },
    );
    expect(within(screen.getByRole("list", { name: "追问记录" })).getByText("汤底是怎么做的？")).toBeInTheDocument();
    expect(screen.getByRole("status")).toHaveTextContent("正在思考…");
    expect(screen.getByRole("button", { name: "含有哪些过敏原？" })).toBeDisabled();

    pending.resolve(
      askSuccess({
        answer: "汤底由猪骨长时间熬制，呈乳白色。",
        followUpSuggestions: ["可以免费加面吗？"],
        warnings: ["汤底含较高盐分。"],
        language: "zh-CN",
      }),
    );

    expect(await screen.findByText("汤底由猪骨长时间熬制，呈乳白色。")).toBeInTheDocument();
    expect(screen.queryByRole("status")).not.toBeInTheDocument();
    expect(screen.getByText("汤底含较高盐分。")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "可以免费加面吗？" })).toBeEnabled();
    expect(screen.queryByRole("button", { name: "含有哪些过敏原？" })).not.toBeInTheDocument();
  });

  it("submits a typed question and clears the input", async () => {
    const user = userEvent.setup();
    askFollowupMock.mockResolvedValue(
      askSuccess({ answer: "可以，这家店提供打包。", language: "zh-CN" }),
    );
    renderResult();

    const input = screen.getByRole("textbox", { name: "输入追问" });
    const send = screen.getByRole("button", { name: "发送追问" });
    expect(send).toBeDisabled();

    await user.type(input, "  可以打包吗？  ");
    expect(send).toBeEnabled();
    await user.click(send);

    expect(askFollowupMock).toHaveBeenCalledWith(
      expect.objectContaining({ question: "可以打包吗？" }),
      { apiKey: TEST_KEY },
    );
    expect(input).toHaveValue("");
    expect(await screen.findByText("可以，这家店提供打包。")).toBeInTheDocument();
    // No new suggestions returned → previous suggestions stay.
    expect(screen.getByRole("button", { name: "汤底是怎么做的？" })).toBeInTheDocument();
  });

  it("rejects questions longer than the configured limit", async () => {
    const user = userEvent.setup();
    renderResult({ config: { maxQuestionLength: 20 } });
    const input = screen.getByRole("textbox", { name: "输入追问" });
    fireEvent.change(input, { target: { value: "问".repeat(21) } });
    await user.click(screen.getByRole("button", { name: "发送追问" }));

    expect(screen.getByRole("alert")).toHaveTextContent("问题不能超过 20 个字。");
    expect(askFollowupMock).not.toHaveBeenCalled();

    fireEvent.change(input, { target: { value: "短问题" } });
    expect(screen.queryByText("问题不能超过 20 个字。")).not.toBeInTheDocument();
    expect(screen.getByRole("button", { name: "发送追问" })).toBeEnabled();
  });

  it("shows a Chinese error with retry when the follow-up request fails", async () => {
    const user = userEvent.setup();
    askFollowupMock.mockRejectedValueOnce(new ApiClientError("AI_UNAVAILABLE", "AI 服务当前繁忙，请稍后重试。", { status: 502 }));
    askFollowupMock.mockResolvedValueOnce(askSuccess({ answer: "第二次成功了。", language: "zh-CN" }));
    renderResult();

    await user.click(screen.getByRole("button", { name: "汤底是怎么做的？" }));

    const alert = await screen.findByRole("alert");
    expect(alert).toHaveTextContent("AI 服务当前繁忙，请稍后重试。");
    expect(within(alert).getByRole("button", { name: "重试" })).toBeInTheDocument();
    expect(within(alert).queryByRole("button", { name: "前往设置" })).not.toBeInTheDocument();

    await user.click(within(alert).getByRole("button", { name: "重试" }));
    expect(await screen.findByText("第二次成功了。")).toBeInTheDocument();
    expect(askFollowupMock).toHaveBeenCalledTimes(2);
    expect(screen.queryByRole("alert")).not.toBeInTheDocument();
  });

  it("shows a follow-up specific hint when the follow-up times out", async () => {
    const user = userEvent.setup();
    askFollowupMock.mockRejectedValueOnce(
      new ApiClientError("AI_TIMEOUT", "AI 响应超时了，请稍后重试。", { status: 504 }),
    );
    renderResult();

    await user.click(screen.getByRole("button", { name: "汤底是怎么做的？" }));

    const alert = await screen.findByRole("alert");
    expect(alert).toHaveTextContent("AI 响应超时了，请稍后重试。");
    expect(alert).toHaveTextContent("追问偶尔需要更长时间");
    expect(alert).not.toHaveTextContent("复杂图片分析时间会更长");
    expect(within(alert).getByRole("button", { name: "重试" })).toBeInTheDocument();
  });

  it("keeps the question visible when the follow-up request fails", async () => {
    const user = userEvent.setup();
    askFollowupMock.mockRejectedValueOnce(
      new ApiClientError("RATE_LIMITED", "操作太频繁了，请稍等片刻再试。", { status: 429, retryAfterSeconds: 30 }),
    );
    renderResult();

    await user.click(screen.getByRole("button", { name: "含有哪些过敏原？" }));
    const alert = await screen.findByRole("alert");
    expect(alert).toHaveTextContent("操作太频繁了，请稍等片刻再试。");
    expect(alert).toHaveTextContent("请约 30 秒 后重试。");
    expect(within(screen.getByRole("list", { name: "追问记录" })).getByText("含有哪些过敏原？")).toBeInTheDocument();
  });

  it("offers a settings shortcut when a follow-up fails due to the personal API key", async () => {
    const user = userEvent.setup();
    askFollowupMock.mockRejectedValueOnce(
      new ApiClientError("API_KEY_REQUIRED", "尚未设置 Gemini API 密钥，请先在「设置 → AI 密钥」中填写。", { status: 401 }),
    );
    const onOpenSettings = vi.fn();
    const { entry } = renderResult({ apiKey: "", onOpenSettings });

    await user.click(screen.getByRole("button", { name: "汤底是怎么做的？" }));

    expect(await screen.findByRole("alert")).toHaveTextContent("尚未设置 Gemini API 密钥");
    expect(loadDailyUsage().count).toBe(0);
    expect(askFollowupMock).toHaveBeenCalledWith(
      expect.objectContaining({ question: "汤底是怎么做的？" }),
      { apiKey: "" },
    );
    const alert = screen.getByRole("alert");
    expect(alert).toHaveTextContent("请前往「设置 → AI 密钥」检查密钥后重试。");
    expect(within(alert).getByRole("button", { name: "重试" })).toBeInTheDocument();
    await user.click(within(alert).getByRole("button", { name: "前往设置" }));
    expect(onOpenSettings).toHaveBeenCalledTimes(1);
    expect(entry.id).toBeTruthy();
  });

  it("also shows the settings shortcut for an invalid key error", async () => {
    const user = userEvent.setup();
    askFollowupMock.mockRejectedValueOnce(
      new ApiClientError("API_KEY_INVALID", "API 密钥无效或无权使用 Gemini 服务，请检查密钥后重试。", { status: 401 }),
    );
    renderResult();

    await user.click(screen.getByRole("button", { name: "汤底是怎么做的？" }));
    const alert = await screen.findByRole("alert");
    expect(alert).toHaveTextContent("API 密钥无效或无权使用 Gemini 服务，请检查密钥后重试。");
    expect(within(alert).getByRole("button", { name: "前往设置" })).toBeInTheDocument();
  });

  it("counts completed follow-ups in the local daily usage and records rate-limit hints", async () => {
    const user = userEvent.setup();
    askFollowupMock.mockResolvedValueOnce(
      askSuccess({ answer: "用猪骨熬制。", language: "zh-CN", followUpSuggestions: [] }),
    );
    renderResult();

    expect(loadDailyUsage().count).toBe(0);
    await user.click(screen.getByRole("button", { name: "汤底是怎么做的？" }));
    expect(await screen.findByText("用猪骨熬制。")).toBeInTheDocument();
    expect(loadDailyUsage().count).toBe(1);
    expect(loadDailyUsage().quotaNotice).toBeUndefined();

    askFollowupMock.mockRejectedValueOnce(
      new ApiClientError("RATE_LIMITED", "Gemini 密钥的请求频率已达上限，请稍后再试。", { status: 429 }),
    );
    await user.click(screen.getByRole("button", { name: "含有哪些过敏原？" }));
    expect(await screen.findByRole("alert")).toHaveTextContent("请求频率已达上限");
    expect(loadDailyUsage().count).toBe(2);
    expect(loadDailyUsage().quotaNotice?.kind).toBe("rate");
  });
});
