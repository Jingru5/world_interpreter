import type { AnalysisResult } from "@look-understand/shared";
import { useMemo } from "react";
import { useSpeech } from "../hooks/useSpeech";
import { buildSpeechText } from "../lib/tts";
import { PauseIcon, PlayIcon, StopIcon } from "./Icons";
import styles from "./ListenButton.module.css";

export interface ListenButtonProps {
  result: AnalysisResult;
}

/** Browser TTS pill: play → pause → resume, with a separate stop button and a no-Chinese-voice notice. */
export function ListenButton({ result }: ListenButtonProps) {
  const script = useMemo(() => buildSpeechText(result), [result]);
  const { supported, status, notice, toggle, stop } = useSpeech(script);

  if (!supported) return null;

  const label = status === "speaking" ? "暂停朗读" : status === "paused" ? "继续朗读" : "朗读结果";

  return (
    <div className={styles.wrap}>
      <div className={styles.controls}>
        <button
          type="button"
          className={`${styles.button} ${status !== "idle" ? styles.active : ""}`}
          onClick={toggle}
          aria-pressed={status === "speaking"}
        >
          {status === "speaking" ? <PauseIcon width={18} height={18} /> : <PlayIcon width={18} height={18} />}
          <span>{label}</span>
          {status === "speaking" ? (
            <span className={styles.bars} aria-hidden="true">
              <i />
              <i />
              <i />
            </span>
          ) : null}
        </button>
        {status !== "idle" ? (
          <button type="button" className={styles.stop} onClick={stop} aria-label="停止朗读">
            <StopIcon width={15} height={15} />
          </button>
        ) : null}
      </div>
      {notice ? (
        <p className={styles.notice} role="note">
          {notice}
        </p>
      ) : null}
    </div>
  );
}
