import { act, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, describe, expect, it, vi } from "vitest";
import { makeAnalysisResult } from "../test/fixtures";
import { ListenButton } from "./ListenButton";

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
  return { lang, name: `voice-${lang}`, voiceURI: `voice-${lang}`, default: false, localService: true } as SpeechSynthesisVoice;
}

interface SynthHarness {
  speak: ReturnType<typeof vi.fn>;
  pause: ReturnType<typeof vi.fn>;
  resume: ReturnType<typeof vi.fn>;
  cancel: ReturnType<typeof vi.fn>;
  spoken: FakeUtterance[];
  setVoices: (voices: SpeechSynthesisVoice[]) => void;
  fireVoicesChanged: () => void;
}

function installSpeech(initialVoices: SpeechSynthesisVoice[] = []): SynthHarness {
  let voices = [...initialVoices];
  const listeners = new Set<() => void>();
  const spoken: FakeUtterance[] = [];
  const speak = vi.fn((utterance: FakeUtterance) => {
    spoken.push(utterance);
  });
  const pause = vi.fn();
  const resume = vi.fn();
  const cancel = vi.fn();
  const synth = {
    getVoices: () => voices,
    speak,
    pause,
    resume,
    cancel,
    addEventListener: (type: string, callback: () => void) => {
      if (type === "voiceschanged") listeners.add(callback);
    },
    removeEventListener: (type: string, callback: () => void) => {
      if (type === "voiceschanged") listeners.delete(callback);
    },
  };
  Object.defineProperty(window, "speechSynthesis", { configurable: true, value: synth });
  (globalThis as { SpeechSynthesisUtterance?: unknown }).SpeechSynthesisUtterance = FakeUtterance;
  return {
    speak,
    pause,
    resume,
    cancel,
    spoken,
    setVoices: (next) => {
      voices = [...next];
    },
    fireVoicesChanged: () => {
      for (const callback of [...listeners]) callback();
    },
  };
}

function uninstallSpeech(): void {
  Reflect.deleteProperty(window, "speechSynthesis");
  Reflect.deleteProperty(globalThis, "SpeechSynthesisUtterance");
}

afterEach(() => {
  uninstallSpeech();
  vi.useRealTimers();
});

describe("ListenButton (browser TTS)", () => {
  it("renders nothing when speech synthesis is unsupported", () => {
    uninstallSpeech();
    const { container } = render(<ListenButton result={makeAnalysisResult()} />);
    expect(container).toBeEmptyDOMElement();
  });

  it("speaks the structured result in Chinese with play, pause, resume and stop", async () => {
    const user = userEvent.setup();
    const harness = installSpeech([fakeVoice("en-US"), fakeVoice("zh-TW"), fakeVoice("zh-CN")]);
    render(<ListenButton result={makeAnalysisResult()} />);

    const button = screen.getByRole("button", { name: "朗读结果" });
    expect(screen.queryByRole("button", { name: "停止朗读" })).not.toBeInTheDocument();

    await user.click(button);

    expect(harness.speak).toHaveBeenCalledTimes(1);
    const utterance = harness.spoken[0];
    expect(utterance?.lang).toBe("zh-CN");
    expect(utterance?.voice?.lang).toBe("zh-CN");
    expect(utterance?.text).toContain("日式豚骨拉面");
    expect(utterance?.text).toContain("注意事项");
    expect(screen.getByRole("button", { name: "暂停朗读" })).toHaveAttribute("aria-pressed", "true");
    expect(screen.getByRole("button", { name: "停止朗读" })).toBeInTheDocument();

    await user.click(screen.getByRole("button", { name: "暂停朗读" }));
    expect(harness.pause).toHaveBeenCalledTimes(1);
    const resumeButton = screen.getByRole("button", { name: "继续朗读" });
    expect(resumeButton).toHaveAttribute("aria-pressed", "false");

    await user.click(resumeButton);
    expect(harness.resume).toHaveBeenCalledTimes(1);
    expect(screen.getByRole("button", { name: "暂停朗读" })).toBeInTheDocument();

    await user.click(screen.getByRole("button", { name: "停止朗读" }));
    expect(harness.cancel).toHaveBeenCalled();
    expect(screen.getByRole("button", { name: "朗读结果" })).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "停止朗读" })).not.toBeInTheDocument();
  });

  it("returns to idle when the utterance finishes or errors", async () => {
    const user = userEvent.setup();
    const harness = installSpeech([fakeVoice("zh-CN")]);
    render(<ListenButton result={makeAnalysisResult()} />);

    await user.click(screen.getByRole("button", { name: "朗读结果" }));
    act(() => harness.spoken[0]?.onend?.());
    expect(screen.getByRole("button", { name: "朗读结果" })).toBeInTheDocument();

    await user.click(screen.getByRole("button", { name: "朗读结果" }));
    act(() => harness.spoken[1]?.onerror?.());
    expect(screen.getByRole("button", { name: "朗读结果" })).toBeInTheDocument();
  });

  it("does not show a voice notice when a Chinese voice exists", () => {
    vi.useFakeTimers();
    installSpeech([fakeVoice("zh-CN")]);
    render(<ListenButton result={makeAnalysisResult()} />);
    act(() => {
      vi.advanceTimersByTime(1500);
    });
    expect(screen.queryByText(/未检测到中文语音/)).not.toBeInTheDocument();
  });

  it("shows a notice when only non-Chinese voices are available", () => {
    installSpeech([fakeVoice("en-US"), fakeVoice("ja-JP")]);
    render(<ListenButton result={makeAnalysisResult()} />);
    expect(screen.getByText("未检测到中文语音，朗读可能没有声音或使用系统默认语音。")).toBeInTheDocument();
  });

  it("waits for asynchronously loaded voices before showing the notice", () => {
    vi.useFakeTimers();
    installSpeech([]);
    render(<ListenButton result={makeAnalysisResult()} />);

    expect(screen.queryByText(/未检测到中文语音/)).not.toBeInTheDocument();
    act(() => {
      vi.advanceTimersByTime(1000);
    });
    expect(screen.getByText(/未检测到中文语音/)).toBeInTheDocument();
  });

  it("hides the notice once voices load asynchronously with a Chinese voice", () => {
    vi.useFakeTimers();
    const harness = installSpeech([]);
    render(<ListenButton result={makeAnalysisResult()} />);
    act(() => {
      harness.setVoices([fakeVoice("zh-CN")]);
      harness.fireVoicesChanged();
    });
    act(() => {
      vi.advanceTimersByTime(1500);
    });
    expect(screen.queryByText(/未检测到中文语音/)).not.toBeInTheDocument();
    expect(screen.getByRole("button", { name: "朗读结果" })).toBeInTheDocument();
  });

  it("cancels speech on unmount", async () => {
    const user = userEvent.setup();
    const harness = installSpeech([fakeVoice("zh-CN")]);
    const { unmount } = render(<ListenButton result={makeAnalysisResult()} />);
    await user.click(screen.getByRole("button", { name: "朗读结果" }));
    const callsBeforeUnmount = harness.cancel.mock.calls.length;
    unmount();
    expect(harness.cancel.mock.calls.length).toBeGreaterThan(callsBeforeUnmount);
  });
});
