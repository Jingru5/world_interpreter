import { useEffect, useState } from "react";
import { useI18n } from "../i18n";
import type { UserFacingError } from "../lib/errors";
import { cx } from "../lib/format";
import { WarningIcon } from "./Icons";
import styles from "./AnalyzingView.module.css";

const PROGRESS_MESSAGES = [
  "正在观察画面…",
  "正在识别文字与物体…",
  "正在结合你的位置与偏好解读…",
  "图片较复杂，AI 正在仔细分析…",
  "快好了，请稍候…",
];

export type AnalyzingPhase = "preparing" | "analyzing" | "error";

export interface AnalyzingViewProps {
  imageSrc: string;
  /** Number of attached photos when more than one was submitted. */
  imageCount?: number;
  phase: AnalyzingPhase;
  error?: UserFacingError;
  onRetry?: () => void;
  onChooseAnother: () => void;
  onCancel?: () => void;
  onOpenSettings?: () => void;
}

/** Minimal full-screen loading state with a scan line over the captured image. */
export function AnalyzingView({
  imageSrc,
  imageCount,
  phase,
  error,
  onRetry,
  onChooseAnother,
  onCancel,
  onOpenSettings,
}: AnalyzingViewProps) {
  const { t } = useI18n();
  const [messageIndex, setMessageIndex] = useState(0);
  const isKeyError = error?.code === "API_KEY_REQUIRED" || error?.code === "API_KEY_INVALID";
  const showOpenSettings = Boolean(isKeyError && onOpenSettings);

  useEffect(() => {
    if (phase !== "analyzing") {
      setMessageIndex(0);
      return;
    }
    const timer = window.setInterval(() => {
      setMessageIndex((index) => (index + 1) % PROGRESS_MESSAGES.length);
    }, 2600);
    return () => window.clearInterval(timer);
  }, [phase]);

  const message = PROGRESS_MESSAGES[messageIndex] ?? PROGRESS_MESSAGES[0]!;

  return (
    <div className={styles.overlay} role="dialog" aria-modal="true" aria-label={phase === "error" ? t("分析失败") : t("正在分析")}>
      <div className={styles.topBar}>
        <span className={styles.brand}>LOOK &amp; UNDERSTAND</span>
        {phase === "error" || !onCancel ? (
          <span className={styles.cancelPlaceholder} />
        ) : (
          <button type="button" className={styles.cancel} onClick={onCancel}>
            {t("取消")}
          </button>
        )}
      </div>

      <div className={styles.stage}>
        <div className={cx(styles.frame, phase === "error" && styles.frameMuted)}>
          <img src={imageSrc} alt={t("正在分析的图片")} className={styles.image} />
          {phase !== "error" ? (
            <>
              <span className={styles.scanLine} aria-hidden="true" />
              <span className={`${styles.corner} ${styles.tl}`} aria-hidden="true" />
              <span className={`${styles.corner} ${styles.tr}`} aria-hidden="true" />
              <span className={`${styles.corner} ${styles.bl}`} aria-hidden="true" />
              <span className={`${styles.corner} ${styles.br}`} aria-hidden="true" />
            </>
          ) : null}
        </div>
      </div>

      {phase === "error" && error ? (
        <div className={styles.errorPanel} role="alert">
          <div className={styles.errorIcon} aria-hidden="true">
            <WarningIcon width={22} height={22} />
          </div>
          <h2 className={styles.errorTitle}>
            {error.code === "IMAGE_UNCLEAR" || error.code === "AI_BLOCKED"
              ? t("这张图片无法可靠解读")
              : isKeyError
                ? t("需要设置 AI 密钥")
                : t("分析没有完成")}
          </h2>
          <p className={styles.errorMessage}>{error.message}</p>
          {error.hint ? <p className={styles.errorHint}>{error.hint}</p> : null}
          <div className={styles.errorActions}>
            {showOpenSettings && onOpenSettings ? (
              <button type="button" className={styles.primaryButton} onClick={onOpenSettings}>
                {t("前往设置")}
              </button>
            ) : null}
            {error.retryable && onRetry ? (
              <button
                type="button"
                className={showOpenSettings ? styles.secondaryButton : styles.primaryButton}
                onClick={onRetry}
              >
                {t("重试")}
              </button>
            ) : null}
            <button
              type="button"
              className={error.retryable || showOpenSettings ? styles.secondaryButton : styles.primaryButton}
              onClick={onChooseAnother}
            >
              {t("换一张")}
            </button>
          </div>
        </div>
      ) : (
        <div className={styles.status} aria-live="polite">
          <p className={styles.statusText}>
            {phase === "preparing"
              ? imageCount && imageCount > 1
                ? t("正在处理 {n} 张图片…", { n: imageCount })
                : t("正在处理图片…")
              : t(message)}
          </p>
          {imageCount && imageCount > 1 ? (
            <p className={styles.imageCount}>{t("共 {n} 张照片 · 已按顺序一起分析", { n: imageCount })}</p>
          ) : null}
          <div className={styles.dots} aria-hidden="true">
            <span />
            <span />
            <span />
          </div>
          <p className={styles.statusHint}>{t("通常需要 10–30 秒，复杂图片可能更久，请保持页面开启")}</p>
        </div>
      )}
    </div>
  );
}
