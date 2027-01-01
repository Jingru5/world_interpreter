import { act, fireEvent, render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { I18nProvider } from "../i18n";
import { ApiClientError, translateStaffMessage } from "../lib/api";
import { loadDailyUsage } from "../lib/usage";
import { makeAnalysisResult, makeContext } from "../test/fixtures";
import { StaffCard } from "./StaffCard";

vi.mock("../lib/api", async (importOriginal) => {
  const actual = await importOriginal<typeof import("../lib/api")>();
  return { ...actual, translateStaffMessage: vi.fn() };
});

const translateMock = vi.mocked(translateStaffMessage);
const TEST_KEY = "AIzaSyTestKey_0123456789abcdef";

class FakeUtterance {
  text: string;
  lang = "";
  rate = 1;
  voice: SpeechSynthesisVoice | null = null;
  onend: (() => void) | null = null;
  onerror: (() => void) | null = null;
  constructor(text: string) {
    this.text = text;
  }
}

function fakeVoice(lang: string): SpeechSynthesisVoice {
  return {
    lang,
    name: `voice-${lang}`,
    voiceURI: `voice-${lang}`,
    default: false,
    localService: true,
  } as SpeechSynthesisVoice;
}

function installSpeech(initialVoices: SpeechSynthesisVoice[] = []): {
  spoken: FakeUtterance[];
  cancel: ReturnType<typeof vi.fn>;
} {
  const spoken: FakeUtterance[] = [];
  const cancel = vi.fn();
  const synth = {
    getVoices: () => initialVoices,
    speak: (utterance: FakeUtterance) => {
      spoken.push(utterance);
    },
    pause: vi.fn(),
    resume: vi.fn(),
    cancel,
    addEventListener: vi.fn(),
    removeEventListener: vi.fn(),
  };
  Object.defineProperty(window, "speechSynthesis", { configurable: true, value: synth });
  (globalThis as { SpeechSynthesisUtterance?: unknown }).SpeechSynthesisUtterance = FakeUtterance;
  return { spoken, cancel };
}

function renderCard(
  overrides: {
    apiKey?: string;
    onClose?: () => void;
    result?: ReturnType<typeof makeAnalysisResult>;
    language?: string;
  } = {},
) {
  const result = overrides.result ?? makeAnalysisResult();
  const getContext = vi.fn(() => makeContext());
  const onClose = overrides.onClose ?? vi.fn();
  const card = (
    <StaffCard
      result={result}
      apiKey={overrides.apiKey ?? TEST_KEY}
      getContext={getContext}
      maxQuestionLength={300}
      onClose={onClose}
    />
  );
  render(overrides.language ? <I18nProvider language={overrides.language}>{card}</I18nProvider> : card);
  return { result, getContext, onClose };
}

beforeEach(() => {
  translateMock.mockReset();
});

afterEach(() => {
  Reflect.deleteProperty(window, "speechSynthesis");
  Reflect.deleteProperty(globalThis, "SpeechSynthesisUtterance");
});

describe("StaffCard communication card", () => {
  it("renders the card chrome in English when the UI language is English", () => {
    renderCard({
      language: "en",
      result: makeAnalysisResult({
        staffCard: {
          languageCode: "ja-JP",
          languageName: "Japanese",
          greeting: "すみません、翻訳アプリを使っています。",
          greetingTranslation: "Excuse me, I'm using a translation app.",
          phrases: [
            { label: "Ask about pork", text: "この料理に豚肉は入っていますか？", translation: "Does this dish contain pork?" },
          ],
        },
      }),
    });

    const dialog = screen.getByRole("dialog", { name: "Show staff" });
    expect(within(dialog).getByText("Japanese")).toBeInTheDocument();
    expect(within(dialog).getByText("Meaning")).toBeInTheDocument();
    expect(within(dialog).getByText("Excuse me, I'm using a translation app.")).toBeInTheDocument();
    expect(within(dialog).getByRole("group", { name: "Choose a phrase to show" })).toBeInTheDocument();
    expect(within(dialog).getByRole("button", { name: "Opening" })).toBeInTheDocument();
    expect(within(dialog).getByText(/Pick a phrase and hand the screen to staff/)).toBeInTheDocument();
    expect(
      within(dialog).getByLabelText("What do you want to say? Type in English to create a Japanese staff card"),
    ).toBeInTheDocument();
    expect(
      within(dialog).getByPlaceholderText("e.g. I'm allergic to peanuts — please confirm this dish has none"),
    ).toBeInTheDocument();
  });

  it("shows the local-language greeting and lets the user switch scene phrases", async () => {
    const user = userEvent.setup();
    renderCard();

    const dialog = screen.getByRole("dialog", { name: "给店员看" });
    expect(within(dialog).getByText(/翻訳アプリを使っています/)).toBeInTheDocument();
    expect(within(dialog).getByText("不好意思，我正在使用翻译应用。能请您帮个忙吗？")).toBeInTheDocument();
    const group = within(dialog).getByRole("group", { name: "选择要展示的句子" });
    expect(within(group).getByRole("button", { name: "先说明来意" })).toHaveAttribute("aria-pressed", "true");

    await user.click(within(group).getByRole("button", { name: "问是否含猪肉" }));
    expect(within(dialog).getByText("この料理に豚肉は入っていますか？")).toBeInTheDocument();
    expect(within(dialog).getByText("这道菜里有猪肉吗？")).toBeInTheDocument();
    expect(within(group).getByRole("button", { name: "问是否含猪肉" })).toHaveAttribute("aria-pressed", "true");
    expect(within(dialog).queryByText(/翻訳アプリを使っています/)).not.toBeInTheDocument();
    expect(within(dialog).queryByText("不好意思，我正在使用翻译应用。能请您帮个忙吗？")).not.toBeInTheDocument();
  });

  it("falls back to short labels when an older saved staff card has no full translations", async () => {
    const user = userEvent.setup();
    renderCard({
      result: makeAnalysisResult({
        staffCard: {
          languageCode: "en-US",
          languageName: "英语",
          greeting: "Hello, could you help me?",
          phrases: [{ label: "问价格", text: "How much is this?" }],
        },
      }),
    });
    const dialog = screen.getByRole("dialog", { name: "给店员看" });
    expect(within(dialog).getByText("先向对方说明来意，请对方帮忙。")).toBeInTheDocument();
    await user.click(within(dialog).getByRole("button", { name: "问价格" }));
    expect(within(dialog).getByText("How much is this?")).toBeInTheDocument();
    // Old cards without a full translation show the short label as both the heading and translation.
    expect(within(dialog).getAllByText("问价格", { selector: "p" })).toHaveLength(2);
  });

  it("translates a short Chinese message into a large local-language card and counts the AI request", async () => {
    const user = userEvent.setup();
    translateMock.mockResolvedValueOnce({
      translation: {
        languageCode: "en-US",
        languageName: "英语",
        localText: "I have a peanut allergy. Does this dish contain peanuts?",
      },
    });
    const { result, getContext } = renderCard();

    const input = screen.getByRole("textbox", { name: "输入想对店员说的话" });
    const send = screen.getByRole("button", { name: "生成沟通卡" });
    expect(send).toBeDisabled();
    await user.type(input, "我对花生过敏，请确认这道菜不含花生。");
    expect(send).toBeEnabled();
    expect(loadDailyUsage().count).toBe(0);

    await user.click(send);

    expect(translateMock).toHaveBeenCalledWith(
      {
        previousResult: result,
        message: "我对花生过敏，请确认这道菜不含花生。",
        context: makeContext(),
      },
      { apiKey: TEST_KEY },
    );
    expect(await screen.findByText("I have a peanut allergy. Does this dish contain peanuts?")).toBeInTheDocument();
    expect(screen.getByText("I have a peanut allergy. Does this dish contain peanuts?").closest("[lang]")).toHaveAttribute(
      "lang",
      "en-US",
    );
    expect(screen.getByText("我对花生过敏，请确认这道菜不含花生。")).toBeInTheDocument();
    expect(screen.getAllByText("英语").length).toBeGreaterThan(0);
    expect(screen.getByRole("button", { name: /我的问题：我对花生过敏，请确认这道…/ })).toHaveAttribute(
      "aria-pressed",
      "true",
    );
    expect(getContext).toHaveBeenCalled();
    expect(input).toHaveValue("");
    expect(loadDailyUsage().count).toBe(1);
  });

  it("shows a staff-specific error with retry when translation fails", async () => {
    const user = userEvent.setup();
    translateMock
      .mockRejectedValueOnce(new ApiClientError("AI_TIMEOUT", "AI 响应超时了，请稍后重试。", { status: 504 }))
      .mockResolvedValueOnce({
        translation: { languageCode: "en-US", languageName: "英语", localText: "How much is this?" },
      });
    renderCard();

    await user.type(screen.getByRole("textbox", { name: "输入想对店员说的话" }), "这个多少钱？");
    await user.click(screen.getByRole("button", { name: "生成沟通卡" }));

    const alert = await screen.findByRole("alert");
    expect(alert).toHaveTextContent("AI 响应超时了，请稍后重试。");
    expect(alert).toHaveTextContent("生成沟通卡超时了；请点击「重试」再试一次。");

    await user.click(within(alert).getByRole("button", { name: "重试" }));
    expect(await screen.findByText("How much is this?")).toBeInTheDocument();
    expect(translateMock).toHaveBeenCalledTimes(2);
  });

  it("speaks the selected phrase with a local-language voice and stops when switching phrases", async () => {
    const user = userEvent.setup();
    const harness = installSpeech([fakeVoice("ja-JP"), fakeVoice("en-US")]);
    renderCard();

    await user.click(screen.getByRole("button", { name: "朗读（日语）" }));
    expect(harness.spoken).toHaveLength(1);
    expect(harness.spoken[0]?.lang).toBe("ja-JP");
    expect(harness.spoken[0]?.voice?.lang).toBe("ja-JP");
    expect(harness.spoken[0]?.text).toContain("翻訳アプリを使っています");
    expect(screen.getByRole("button", { name: "暂停朗读" })).toBeInTheDocument();

    await user.click(screen.getByRole("button", { name: "问推荐菜" }));
    expect(harness.cancel).toHaveBeenCalled();
    expect(screen.getByRole("button", { name: "朗读（日语）" })).toBeInTheDocument();
    expect(screen.getByText("おすすめのメニューは何ですか？")).toBeInTheDocument();
  });

  it("uses the custom translation's language for speech and closes on Escape", async () => {
    const user = userEvent.setup();
    const harness = installSpeech([fakeVoice("ja-JP"), fakeVoice("en-US")]);
    translateMock.mockResolvedValueOnce({
      translation: { languageCode: "en-US", languageName: "英语", localText: "Does this contain peanuts?" },
    });
    const { onClose } = renderCard();

    await user.type(screen.getByRole("textbox", { name: "输入想对店员说的话" }), "这个含花生吗？");
    await user.click(screen.getByRole("button", { name: "生成沟通卡" }));
    await screen.findByText("Does this contain peanuts?");

    expect(screen.getByText("这个含花生吗？")).toBeInTheDocument();

    await user.click(screen.getByRole("button", { name: "朗读（英语）" }));
    expect(harness.spoken).toHaveLength(1);
    expect(harness.spoken[0]?.lang).toBe("en-US");
    expect(harness.spoken[0]?.voice?.lang).toBe("en-US");
    expect(harness.spoken[0]?.text).toBe("Does this contain peanuts?");

    act(() => {
      fireEvent.keyDown(window, { key: "Escape" });
    });
    expect(onClose).toHaveBeenCalledTimes(1);
  });
});
