import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { pickVoiceForLanguage, SPEECH_LANG } from "../lib/tts";

export type SpeechStatus = "idle" | "speaking" | "paused";

export interface UseSpeechResult {
  supported: boolean;
  status: SpeechStatus;
  hasVoice: boolean;
  voicesLoaded: boolean;
  /** Shown when no TTS voice for the requested language is available on this device. */
  notice?: string;
  toggle: () => void;
  stop: () => void;
}

type UtteranceCtor = typeof SpeechSynthesisUtterance;

function getSynth(): SpeechSynthesis | null {
  try {
    if (typeof window !== "undefined" && "speechSynthesis" in window) return window.speechSynthesis;
  } catch {
    // ignore
  }
  return null;
}

function getUtteranceCtor(): UtteranceCtor | null {
  const ctor = (globalThis as { SpeechSynthesisUtterance?: UtteranceCtor }).SpeechSynthesisUtterance;
  return typeof ctor === "function" ? ctor : null;
}

const DEFAULT_NO_VOICE_NOTICE = (label: string) =>
  `未检测到${label}语音，朗读可能没有声音或使用系统默认语音。`;

/** Browser text-to-speech (Web Speech API) with play / pause / resume / stop and cleanup. */
export function useSpeech(
  text: string,
  lang: string = SPEECH_LANG,
  voiceLabel = "中文",
  noVoiceNotice: (label: string) => string = DEFAULT_NO_VOICE_NOTICE,
): UseSpeechResult {
  const synthRef = useRef<SpeechSynthesis | null>(null);
  const [supported] = useState<boolean>(() => {
    const synth = getSynth();
    const ctor = getUtteranceCtor();
    if (synth && ctor) {
      synthRef.current = synth;
      return true;
    }
    return false;
  });
  const [voices, setVoices] = useState<SpeechSynthesisVoice[]>([]);
  const [voicesLoaded, setVoicesLoaded] = useState(false);
  const [status, setStatus] = useState<SpeechStatus>("idle");
  const utteranceRef = useRef<SpeechSynthesisUtterance | null>(null);
  const textRef = useRef(text);
  textRef.current = text;

  useEffect(() => {
    if (!supported) return;
    const synth = synthRef.current;
    if (!synth) return;
    const refresh = () => {
      let list: SpeechSynthesisVoice[] = [];
      try {
        list = synth.getVoices() ?? [];
      } catch {
        list = [];
      }
      setVoices(list);
      if (list.length > 0) setVoicesLoaded(true);
    };
    refresh();
    // Some browsers populate voices asynchronously; don't show a "no voice" notice before then.
    const timer = window.setTimeout(() => setVoicesLoaded(true), 1000);
    try {
      synth.addEventListener("voiceschanged", refresh);
    } catch {
      synth.onvoiceschanged = refresh;
    }
    return () => {
      window.clearTimeout(timer);
      try {
        synth.removeEventListener("voiceschanged", refresh);
      } catch {
        synth.onvoiceschanged = null;
      }
    };
  }, [supported]);

  useEffect(() => {
    return () => {
      utteranceRef.current = null;
      try {
        synthRef.current?.cancel();
      } catch {
        // ignore
      }
    };
  }, []);

  const choice = useMemo(() => pickVoiceForLanguage(voices, lang), [voices, lang]);

  const toggle = useCallback(() => {
    const synth = synthRef.current;
    if (!supported || !synth) return;

    if (status === "speaking") {
      try {
        synth.pause();
      } catch {
        // ignore
      }
      setStatus("paused");
      return;
    }
    if (status === "paused") {
      try {
        synth.resume();
      } catch {
        // ignore
      }
      setStatus("speaking");
      return;
    }

    const script = textRef.current.trim();
    const Ctor = getUtteranceCtor();
    if (!script || !Ctor) return;

    try {
      synth.cancel();
    } catch {
      // ignore
    }
    const utterance = new Ctor(script);
    utterance.lang = lang;
    utterance.rate = 1;
    if (choice.voice) utterance.voice = choice.voice;
    const finish = () => {
      if (utteranceRef.current === utterance) {
        utteranceRef.current = null;
        setStatus("idle");
      }
    };
    utterance.onend = finish;
    utterance.onerror = finish;
    utteranceRef.current = utterance;
    try {
      synth.speak(utterance);
      setStatus("speaking");
    } catch {
      utteranceRef.current = null;
      setStatus("idle");
    }
  }, [choice.voice, lang, status, supported]);

  const stop = useCallback(() => {
    const synth = synthRef.current;
    if (!synth) return;
    utteranceRef.current = null;
    try {
      synth.cancel();
    } catch {
      // ignore
    }
    setStatus("idle");
  }, []);

  return {
    supported,
    status,
    hasVoice: choice.hasVoice,
    voicesLoaded,
    ...(voicesLoaded && !choice.hasVoice ? { notice: noVoiceNotice(voiceLabel) } : {}),
    toggle,
    stop,
  };
}
