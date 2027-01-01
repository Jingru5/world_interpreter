import type { EvidenceLevel, PublicConfig, UserContext } from "@look-understand/shared";
import { useCallback, useEffect, useMemo, useRef, useState, type FormEvent } from "react";
import { useI18n } from "../i18n";
import { askFollowup } from "../lib/api";
import { describeError } from "../lib/errors";
import { createId, cx, sceneEmoji, sceneLabel } from "../lib/format";
import { entryImages, type HistoryEntry } from "../lib/history";
import type { ResponseFontSize } from "../lib/settings";
import { trackAiUsage } from "../lib/usage";
import { BackIcon, CheckIcon, InfoIcon, SendIcon, SparkIcon, WarningIcon } from "./Icons";
import { ListenButton } from "./ListenButton";
import { StaffCard } from "./StaffCard";
import styles from "./ResultView.module.css";

export interface ResultViewProps {
  entry: HistoryEntry;
  config: PublicConfig;
  /** Personal Gemini API key saved on this device; empty when not set. */
  apiKey: string;
  /** Display-only size for the AI result and follow-up answers. */
  fontSize: ResponseFontSize;
  getContext: () => UserContext;
  onClose: () => void;
  onOpenSettings?: () => void;
}

interface Turn {
  id: string;
  question: string;
  pending: boolean;
  answer?: string;
  warnings?: string[];
  error?: string;
  errorCode?: string;
  errorHint?: string;
}

const EVIDENCE_META: Record<EvidenceLevel, { label: string; tone: "good" | "warn" | "low" }> = {
  high: { label: "识别把握较高", tone: "good" },
  medium: { label: "部分内容为推断", tone: "warn" },
  low: { label: "识别不确定，仅供参考", tone: "low" },
};

/**
 * Full-screen result renderer. Shows the one-sentence conclusion and key actions first in
 * large type, then image/text/details/follow-ups. Everything is rendered dynamically from
 * the structured AnalysisResult — no per-scene templates.
 */
export function ResultView({ entry, config, apiKey, fontSize, getContext, onClose, onOpenSettings }: ResultViewProps) {
  const { language, t } = useI18n();
  const { result } = entry;
  const images = useMemo(() => entryImages(entry), [entry]);
  const [turns, setTurns] = useState<Turn[]>([]);
  const [input, setInput] = useState("");
  const [sending, setSending] = useState(false);
  const [composerError, setComposerError] = useState<string | null>(null);
  const [suggestions, setSuggestions] = useState<string[]>(result.followUpSuggestions ?? []);
  const [staffCardOpen, setStaffCardOpen] = useState(false);
  const endRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape" && !staffCardOpen) onClose();
    };
    window.addEventListener("keydown", onKeyDown);
    return () => {
      document.body.style.overflow = previousOverflow;
      window.removeEventListener("keydown", onKeyDown);
    };
  }, [onClose, staffCardOpen]);

  useEffect(() => {
    // Only follow the thread once the user has asked something; on open, show the result from the top.
    if (turns.length === 0 && !sending) return;
    endRef.current?.scrollIntoView?.({ behavior: "smooth", block: "end" });
  }, [turns.length, sending]);

  const ask = useCallback(
    async (turnId: string, question: string) => {
      setSending(true);
      try {
        const { answer } = await trackAiUsage(apiKey, () =>
          askFollowup(
            {
              images,
              previousResult: result,
              question,
              context: getContext(),
            },
            { apiKey },
          ),
        );
        setTurns((previous) =>
          previous.map((turn) =>
            turn.id === turnId
              ? {
                  id: turn.id,
                  question: turn.question,
                  pending: false,
                  answer: answer.answer,
                  ...(answer.warnings && answer.warnings.length > 0 ? { warnings: answer.warnings } : {}),
                }
              : turn,
          ),
        );
        // Keep the previous chips when the model does not propose new questions.
        if (answer.followUpSuggestions && answer.followUpSuggestions.length > 0) {
          setSuggestions(answer.followUpSuggestions);
        }
      } catch (error) {
        const info = describeError(error, "followup", language);
        setTurns((previous) =>
          previous.map((turn) =>
            turn.id === turnId
              ? {
                  id: turn.id,
                  question: turn.question,
                  pending: false,
                  error: info.message,
                  errorCode: info.code,
                  ...(info.hint ? { errorHint: info.hint } : {}),
                }
              : turn,
          ),
        );
      } finally {
        setSending(false);
      }
    },
    [apiKey, getContext, images, language, result],
  );

  const submitQuestion = useCallback(
    (raw: string) => {
      const question = raw.trim();
      if (!question || sending) return;
      if (question.length > config.maxQuestionLength) {
        setComposerError(t("问题不能超过 {max} 个字。", { max: config.maxQuestionLength }));
        return;
      }
      setComposerError(null);
      setInput("");
      const turnId = createId();
      setTurns((previous) => [...previous, { id: turnId, question, pending: true }]);
      void ask(turnId, question);
    },
    [ask, config.maxQuestionLength, sending, t],
  );

  const retryTurn = useCallback(
    (turn: Turn) => {
      if (sending) return;
      setTurns((previous) =>
        previous.map((item) => (item.id === turn.id ? { id: item.id, question: item.question, pending: true } : item)),
      );
      void ask(turn.id, turn.question);
    },
    [ask, sending],
  );

  const handleSubmit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    submitQuestion(input);
  };

  const evidence = EVIDENCE_META[result.evidenceLevel];
  const languageLabel = config.targetLanguages.find((language) => language.code === result.language)?.label;
  const canSend = !sending && input.trim().length > 0;
  const bottomLine = result.bottomLine || result.summary;

  return (
    <div
      className={styles.overlay}
      data-font-size={fontSize}
      role="dialog"
      aria-modal="true"
      aria-label={t("识别结果")}
    >
      <header className={styles.topBar}>
        <button type="button" className={styles.backButton} onClick={onClose}>
          <BackIcon width={20} height={20} />
          <span>{t("返回")}</span>
        </button>
        <span className={styles.topTitle}>{t("识别结果")}</span>
        <span className={styles.topSpacer} aria-hidden="true" />
      </header>

      <div className={styles.scroll}>
        <div className={styles.content}>
          <header className={styles.heading}>
            <h1 className={styles.title}>{result.title}</h1>
            {result.subtitle ? <p className={styles.subtitle}>{result.subtitle}</p> : null}
          </header>

          <div className={styles.metaRow}>
            <span className={styles.sceneTag}>
              <span aria-hidden="true">{sceneEmoji(result.scene)}</span>
              {sceneLabel(result.scene, language)}
            </span>
            <span className={cx(styles.evidence, styles[evidence.tone])}>
              {evidence.tone === "good" ? (
                <CheckIcon width={14} height={14} />
              ) : (
                <InfoIcon width={14} height={14} />
              )}
              {t(evidence.label)}
            </span>
            <span className={styles.confidence}>
              {t("AI 自评置信度约 {percent}%", { percent: Math.round(result.sceneConfidence * 100) })}
            </span>
          </div>

          {result.evidenceLevel === "low" ? (
            <aside className={styles.evidenceNotice} aria-label={t("识别可信度提示")}>
              <div className={styles.evidenceNoticeBody}>
                <WarningIcon width={18} height={18} />
                <p>{t("照片信息不够清晰，识别结果可能不准确。建议靠近主体、保证光线充足后重新拍摄或换一张照片。")}</p>
              </div>
              <button type="button" className={styles.evidenceRetake} onClick={onClose}>
                {t("重新拍摄")}
              </button>
            </aside>
          ) : null}

          <section className={styles.conclusionCard} aria-label={t("先看结论")}>
            <p className={styles.conclusionEyebrow}>{t("先看结论")}</p>
            <p className={styles.bottomLine}>{bottomLine}</p>
            {result.keyPoints && result.keyPoints.length > 0 ? (
              <ul className={styles.keyPoints} aria-label={t("关键要点")}>
                {result.keyPoints.map((point, index) => (
                  <li key={`${index}-${point}`}>{point}</li>
                ))}
              </ul>
            ) : null}
            <div className={styles.quickActions}>
              <ListenButton result={result} />
              {result.staffCard ? (
                <button
                  type="button"
                  className={styles.staffOpenButton}
                  onClick={() => setStaffCardOpen(true)}
                >
                  <SparkIcon width={18} height={18} />
                  <span>
                    {t("给店员/医生看（{language}）", { language: result.staffCard.languageName })}
                  </span>
                </button>
              ) : null}
            </div>
          </section>

          {result.warnings && result.warnings.length > 0 ? (
            <aside className={styles.warnings} aria-label={t("注意事项")}>
              <div className={styles.warningsHead}>
                <WarningIcon width={18} height={18} />
                <h2>{t("注意事项")}</h2>
              </div>
              <ul>
                {result.warnings.map((warning, index) => (
                  <li key={`${index}-${warning}`}>{warning}</li>
                ))}
              </ul>
            </aside>
          ) : null}

          <details className={styles.mediaDetails}>
            <summary className={styles.mediaSummary}>
              {images.length > 1
                ? t("查看原图（{n} 张）", { n: images.length })
                : t("查看原图")}
            </summary>
            <div className={styles.mediaGrid}>
              {images.map((src, index) => (
                <img
                  key={`${index}-${src.slice(-16)}`}
                  src={src}
                  alt={
                    index === 0
                      ? result.title
                      : t("{title} 第 {n} 张", { title: result.title, n: index + 1 })
                  }
                  className={styles.mediaImage}
                />
              ))}
            </div>
          </details>

          {result.detectedObjects.length > 0 ? (
            <ul className={styles.objects} aria-label={t("画面中识别到的对象")}>
              {result.detectedObjects.map((item, index) => (
                <li key={`${index}-${item}`}>{item}</li>
              ))}
            </ul>
          ) : null}

          {result.originalText ? (
            <section className={styles.textCard} aria-label={t("原文与译文")}>
              <div className={styles.textRow}>
                <span className={styles.textLabel}>{t("原文")}</span>
                <p className={styles.original}>{result.originalText}</p>
              </div>
              {result.translation ? (
                <div className={cx(styles.textRow, styles.translationRow)}>
                  <span className={styles.textLabel}>
                    {languageLabel
                      ? t("译文 · {language}", { language: languageLabel })
                      : t("译文")}
                  </span>
                  <p className={styles.translation}>{result.translation}</p>
                </div>
              ) : null}
            </section>
          ) : null}

          <section className={styles.detailsSection} aria-label={t("详细说明")}>
            <h2 className={styles.detailsHeading}>{t("详细说明")}</h2>
            <p className={styles.summary}>{result.summary}</p>
            {result.sections.length > 0 ? (
              <div className={styles.sections}>
                {result.sections.map((section, index) => (
                  <section className={styles.sectionCard} key={`${index}-${section.heading}`}>
                    <span className={styles.sectionNumber} aria-hidden="true">
                      {String(index + 1).padStart(2, "0")}
                    </span>
                    <div className={styles.sectionBody}>
                      <h2 className={styles.sectionHeading}>{section.heading}</h2>
                      <p className={styles.sectionContent}>{section.content}</p>
                    </div>
                  </section>
                ))}
              </div>
            ) : null}
          </section>

          <section className={styles.followUp} aria-labelledby="followup-heading">
            <div className={styles.followUpHead}>
              <h2 id="followup-heading" className={styles.followUpTitle}>
                {t("还想了解什么？")}
              </h2>
              <span className={styles.followUpSub}>{t("AI 会结合这张图片回答")}</span>
            </div>

            {suggestions.length > 0 ? (
              <div className={styles.chips} role="group" aria-label={t("推荐追问")}>
                {suggestions.map((suggestion, index) => (
                  <button
                    key={`${index}-${suggestion}`}
                    type="button"
                    className={styles.chip}
                    onClick={() => submitQuestion(suggestion)}
                    disabled={sending}
                  >
                    <SparkIcon width={14} height={14} />
                    <span>{suggestion}</span>
                  </button>
                ))}
              </div>
            ) : null}

            {turns.length > 0 ? (
              <ol className={styles.thread} aria-label={t("追问记录")}>
                {turns.map((turn) => (
                  <li key={turn.id} className={styles.turn}>
                    <p className={styles.question}>{turn.question}</p>
                    {turn.pending ? (
                      <div className={styles.thinking} role="status">
                        <span />
                        <span />
                        <span />
                        <em>{t("正在思考…")}</em>
                      </div>
                    ) : turn.error ? (
                      <div className={styles.turnError} role="alert">
                        <p>{turn.error}</p>
                        {turn.errorHint ? <p className={styles.turnErrorHint}>{turn.errorHint}</p> : null}
                        <div className={styles.turnErrorActions}>
                          {onOpenSettings &&
                          (turn.errorCode === "API_KEY_REQUIRED" || turn.errorCode === "API_KEY_INVALID") ? (
                            <button
                              type="button"
                              className={styles.settingsButton}
                              onClick={onOpenSettings}
                              disabled={sending}
                            >
                              {t("前往设置")}
                            </button>
                          ) : null}
                          <button
                            type="button"
                            className={styles.retryButton}
                            onClick={() => retryTurn(turn)}
                            disabled={sending}
                          >
                            {t("重试")}
                          </button>
                        </div>
                      </div>
                    ) : (
                      <>
                        <p className={styles.answer}>{turn.answer}</p>
                        {turn.warnings && turn.warnings.length > 0 ? (
                          <ul className={styles.turnWarnings}>
                            {turn.warnings.map((warning, index) => (
                              <li key={`${index}-${warning}`}>{warning}</li>
                            ))}
                          </ul>
                        ) : null}
                      </>
                    )}
                  </li>
                ))}
              </ol>
            ) : null}

            <div ref={endRef} />
          </section>

          <footer className={styles.disclaimer}>
            <p>{t(config.aiDisclosure)}</p>
            <p>
              {t("AI 生成的内容可能有误，请结合实际情况判断；医疗、用药、法律与安全相关信息请以实物说明或专业人士意见为准。")}
            </p>
          </footer>
        </div>
      </div>

      <form className={styles.composer} onSubmit={handleSubmit} aria-label={t("追问输入")}>
        {composerError ? (
          <p className={styles.composerError} role="alert">
            {composerError}
          </p>
        ) : null}
        <div className={styles.composerRow}>
          <input
            type="text"
            className={styles.composerInput}
            value={input}
            onChange={(event) => {
              setInput(event.target.value);
              if (composerError) setComposerError(null);
            }}
            placeholder={t("追问关于这张图片的问题…")}
            aria-label={t("输入追问")}
            maxLength={config.maxQuestionLength}
            enterKeyHint="send"
            autoComplete="off"
          />
          <button type="submit" className={styles.sendButton} disabled={!canSend} aria-label={t("发送追问")}>
            <SendIcon width={18} height={18} />
          </button>
        </div>
      </form>

      {staffCardOpen && result.staffCard ? (
        <StaffCard
          result={result}
          apiKey={apiKey}
          getContext={getContext}
          maxQuestionLength={config.maxQuestionLength}
          onClose={() => setStaffCardOpen(false)}
        />
      ) : null}
    </div>
  );
}
