import type { AnalysisResult } from "@look-understand/shared";
import { useMemo } from "react";
import { useSpeech } from "../hooks/useSpeech";
import { useI18n } from "../i18n";
import { buildSpeechText } from "../lib/tts";
import { PauseIcon, PlayIcon, StopIcon } from "./Icons";
import styles from "./ListenButton.module.css";

export interface ListenButtonProps {
  result: AnalysisResult;
}

/** Browser TTS pill: play → pause → resume, with a separate stop button and a no-voice notice. */
export function ListenButton({ result }: ListenButtonProps) {
  const { language, t } = useI18n();
  const script = useMemo(() => buildSpeechText(result, language), [result, language]);
  const speechLang = language === "en" ? "en-US" : "zh-CN";
  const voiceLabel = language === "en" ? "English" : "中文";
  const noVoiceNotice = (label: string) =>
    t("未检测到{voiceLabel}语音，朗读可能没有声音或使用系统默认语音。", { voiceLabel: label });
  const { supported, status, notice, toggle, stop } = useSpeech(script, speechLang, voiceLabel, noVoiceNotice);

  if (!supported) return null;

  const label =
    status === "speaking"
      ? t("暂停朗读")
      : status === "paused"
        ? t("继续朗读")
        : t("朗读结果");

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
          <button type="button" className={styles.stop} onClick={stop} aria-label={t("停止朗读")}>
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
