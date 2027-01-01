import type { AnalysisResult, UserContext } from "@look-understand/shared";
import { useEffect, useMemo, useState, type FormEvent } from "react";
import { useSpeech } from "../hooks/useSpeech";
import { translateStaffMessage } from "../lib/api";
import { describeError, type UserFacingError } from "../lib/errors";
import { createId, cx } from "../lib/format";
import { trackAiUsage } from "../lib/usage";
import { BackIcon, PauseIcon, PlayIcon, SendIcon, StopIcon, WarningIcon } from "./Icons";
import styles from "./StaffCard.module.css";

export interface StaffCardProps {
  result: AnalysisResult;
  apiKey: string;
  getContext: () => UserContext;
  maxQuestionLength: number;
  onClose: () => void;
}

interface CardOption {
  key: string;
  label: string;
  text: string;
  translation: string;
  languageCode: string;
  languageName: string;
}

/**
 * Full-screen, large-type local-language communication card. Shows scene-specific phrases
 * generated with the analysis, speaks them with a matching local voice, and can translate
 * a short custom Chinese sentence into the local language for showing to staff.
 */
export function StaffCard({ result, apiKey, getContext, maxQuestionLength, onClose }: StaffCardProps) {
  const card = result.staffCard;
  const [customOptions, setCustomOptions] = useState<CardOption[]>([]);
  const [selectedKey, setSelectedKey] = useState("greeting");
  const [input, setInput] = useState("");
  const [sending, setSending] = useState(false);
  const [error, setError] = useState<UserFacingError | null>(null);
  const [lastMessage, setLastMessage] = useState<string | null>(null);

  const baseOptions = useMemo<CardOption[]>(() => {
    if (!card) return [];
    return [
      {
        key: "greeting",
        label: "先说明来意",
        text: card.greeting,
        translation: card.greetingTranslation || "先向对方说明来意，请对方帮忙。",
        languageCode: card.languageCode,
        languageName: card.languageName,
      },
      ...card.phrases.map((phrase, index) => ({
        key: `phrase-${index}`,
        label: phrase.label,
        text: phrase.text,
        translation: phrase.translation || phrase.label,
        languageCode: card.languageCode,
        languageName: card.languageName,
      })),
    ];
  }, [card]);

  const options = useMemo(() => [...baseOptions, ...customOptions], [baseOptions, customOptions]);
  const selected = options.find((option) => option.key === selectedKey) ?? options[0];

  const { supported, status, notice, toggle, stop } = useSpeech(
    selected?.text ?? "",
    selected?.languageCode ?? "zh-CN",
    selected?.languageName ?? "中文",
  );

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        event.stopPropagation();
        onClose();
      }
    };
    window.addEventListener("keydown", onKeyDown, true);
    return () => window.removeEventListener("keydown", onKeyDown, true);
  }, [onClose]);

  const submitMessage = async (raw: string) => {
    const message = raw.trim();
    if (!message || sending) return;
    if (message.length > maxQuestionLength) {
      setError({ code: "INVALID_REQUEST", message: `问题不能超过 ${maxQuestionLength} 个字。`, retryable: false });
      return;
    }
    setSending(true);
    setError(null);
    setLastMessage(message);
    try {
      const { translation } = await trackAiUsage(apiKey, () =>
        translateStaffMessage(
          { previousResult: result, message, context: getContext() },
          { apiKey },
        ),
      );
      const key = `custom-${createId()}`;
      const shortLabel = message.length > 12 ? `${message.slice(0, 12)}…` : message;
      stop();
      setCustomOptions((previous) => [
        ...previous,
        {
          key,
          label: `我的问题：${shortLabel}`,
          text: translation.localText,
          translation: message,
          languageCode: translation.languageCode,
          languageName: translation.languageName,
        },
      ]);
      setSelectedKey(key);
      setInput("");
    } catch (caught) {
      setError(describeError(caught, "staff"));
    } finally {
      setSending(false);
    }
  };

  const handleSubmit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    void submitMessage(input);
  };

  if (!card || !selected) return null;

  const speechLabel =
    status === "speaking"
      ? "暂停朗读"
      : status === "paused"
        ? "继续朗读"
        : `朗读（${selected.languageName}）`;

  return (
    <div className={styles.overlay} role="dialog" aria-modal="true" aria-label="给店员看">
      <header className={styles.topBar}>
        <button type="button" className={styles.closeButton} onClick={onClose}>
          <BackIcon width={20} height={20} />
          <span>关闭沟通卡</span>
        </button>
        <span className={styles.topTitle}>给店员看</span>
        <span className={styles.languageBadge}>{selected.languageName}</span>
      </header>

      <div className={styles.scroll}>
        <div className={styles.content}>
          <p className={styles.intro}>
            选一句话，把屏幕递给店员看；也可以点「朗读」播放{selected.languageName}。
          </p>

          <div className={styles.selector} role="group" aria-label="选择要展示的句子">
            {options.map((option) => {
              const active = option.key === selected.key;
              return (
                <button
                  key={option.key}
                  type="button"
                  className={cx(styles.option, active && styles.optionActive)}
                  aria-pressed={active}
                  onClick={() => {
                    stop();
                    setSelectedKey(option.key);
                  }}
                >
                  {option.label}
                </button>
              );
            })}
          </div>

          <div className={styles.card} lang={selected.languageCode}>
            <p className={styles.cardLabel}>{selected.label}</p>
            <p className={styles.cardText}>{selected.text}</p>
            <div className={styles.cardTranslation} lang="zh-CN">
              <span className={styles.cardTranslationLabel}>中文意思</span>
              <p>{selected.translation}</p>
            </div>
          </div>

          {supported ? (
            <div className={styles.speechRow}>
              <button
                type="button"
                className={styles.speakButton}
                onClick={toggle}
                aria-pressed={status === "speaking"}
              >
                {status === "speaking" ? (
                  <PauseIcon width={20} height={20} />
                ) : (
                  <PlayIcon width={20} height={20} />
                )}
                <span>{speechLabel}</span>
              </button>
              {status !== "idle" ? (
                <button type="button" className={styles.stopButton} onClick={stop} aria-label="停止朗读">
                  <StopIcon width={16} height={16} />
                </button>
              ) : null}
            </div>
          ) : null}

          {notice ? (
            <p className={styles.voiceNotice} role="note">
              {notice}
            </p>
          ) : null}

          <form className={styles.composer} onSubmit={handleSubmit} aria-label="自定义沟通卡">
            <label htmlFor="staff-message-input" className={styles.composerLabel}>
              想对店员说什么？输入中文，生成{selected.languageName}沟通卡
            </label>
            <div className={styles.composerRow}>
              <input
                id="staff-message-input"
                type="text"
                className={styles.composerInput}
                value={input}
                onChange={(event) => {
                  setInput(event.target.value);
                  if (error) setError(null);
                }}
                placeholder="例如：我对花生过敏，请确认这道菜不含花生"
                aria-label="输入想对店员说的话"
                maxLength={maxQuestionLength}
                autoComplete="off"
                enterKeyHint="send"
              />
              <button
                type="submit"
                className={styles.sendButton}
                disabled={!input.trim() || sending}
                aria-label={sending ? "正在生成沟通卡" : "生成沟通卡"}
              >
                <SendIcon width={18} height={18} />
              </button>
            </div>
            <p className={styles.composerHint}>
              {sending ? "正在翻译成当地语言…" : "会使用 1 次 AI 额度；生成的句子只在本机显示，不会保存到历史。"}
            </p>
          </form>

          {error ? (
            <div className={styles.error} role="alert">
              <WarningIcon width={18} height={18} />
              <div className={styles.errorBody}>
                <p>{error.message}</p>
                {error.hint ? <p className={styles.errorHint}>{error.hint}</p> : null}
                {error.retryable && lastMessage ? (
                  <button
                    type="button"
                    className={styles.retryButton}
                    onClick={() => void submitMessage(lastMessage)}
                    disabled={sending}
                  >
                    重试
                  </button>
                ) : null}
              </div>
            </div>
          ) : null}
        </div>
      </div>
    </div>
  );
}
