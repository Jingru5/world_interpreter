import type { PublicConfig, UserContext } from "@look-understand/shared";
import { useCallback, useEffect, useRef, useState, type ChangeEvent } from "react";
import { useDailyUsage } from "../hooks/useDailyUsage";
import { useI18n } from "../i18n";
import { analyzeImage } from "../lib/api";
import { describeError, type UserFacingError } from "../lib/errors";
import { createId } from "../lib/format";
import type { HistoryEntry } from "../lib/history";
import { compressImage, createThumbnail, type CompressedImage } from "../lib/image/compress";
import { validateImageFile } from "../lib/image/validate";
import { AI_STUDIO_RATE_LIMIT_URL, quotaNoticeText, trackAiUsage } from "../lib/usage";
import { AnalyzingView } from "./AnalyzingView";
import { CameraCapture } from "./CameraCapture";
import { HistoryList } from "./HistoryList";
import { CameraIcon, EyeMark, UploadIcon } from "./Icons";
import { PreviewSheet } from "./PreviewSheet";
import styles from "./TranslatePage.module.css";

export interface TranslatePageProps {
  config: PublicConfig;
  /** Personal Gemini API key saved on this device; empty when not set. */
  apiKey: string;
  getContext: () => UserContext;
  history: HistoryEntry[];
  onSelectEntry: (entry: HistoryEntry) => void;
  onAnalyzed: (entry: HistoryEntry) => void;
  onOpenSettings?: () => void;
  /** Current app + translation language. */
  targetLanguage?: string;
  /** Lets the user switch the shared app/translation language from the header. */
  onLanguageChange?: (language: string) => void;
}

interface PickedImage {
  blob: Blob;
  previewUrl: string;
  source: "camera" | "upload";
  fileName?: string;
}

interface PreviewDraft {
  images: PickedImage[];
  activeIndex: number;
  highDetail: boolean;
}

type RunState =
  | {
      step: "analyzing";
      picked: PickedImage[];
      highDetail: boolean;
      imageDataUrls: string[] | null;
      thumbnailDataUrl?: string;
    }
  | {
      step: "error";
      picked: PickedImage[];
      highDetail: boolean;
      imageDataUrls: string[] | null;
      thumbnailDataUrl?: string;
      error: UserFacingError;
    };

function revokePreviewUrl(url: string): void {
  try {
    if (url.startsWith("blob:") && typeof URL.revokeObjectURL === "function") {
      URL.revokeObjectURL(url);
    }
  } catch {
    // ignore
  }
}

function revokeImages(images: PickedImage[]): void {
  for (const image of images) revokePreviewUrl(image.previewUrl);
}

const THUMBNAIL_SIZE = 320;
const THUMBNAIL_QUALITY = 0.72;

/** Landing tab: hero → camera/upload (up to 4 photos) → preview → analyzing; saved results open in ResultView. */
export function TranslatePage({
  config,
  apiKey,
  getContext,
  history,
  onSelectEntry,
  onAnalyzed,
  onOpenSettings,
  targetLanguage,
  onLanguageChange,
}: TranslatePageProps) {
  const { language, t } = useI18n();
  const [preview, setPreview] = useState<PreviewDraft | null>(null);
  const [cameraOpen, setCameraOpen] = useState(false);
  const [run, setRun] = useState<RunState | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const usage = useDailyUsage();
  const fileInputRef = useRef<HTMLInputElement>(null);
  const runIdRef = useRef(0);
  const previewRef = useRef<PreviewDraft | null>(preview);
  const runRef = useRef<RunState | null>(run);
  const uploadTargetRef = useRef<"new" | "add">("new");
  previewRef.current = preview;
  runRef.current = run;

  const overlayOpen = preview !== null || cameraOpen || run !== null;
  const maxImages = config.maxImages;

  useEffect(() => {
    if (!overlayOpen) return;
    const previous = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => {
      document.body.style.overflow = previous;
    };
  }, [overlayOpen]);

  useEffect(() => {
    return () => {
      runIdRef.current += 1;
      if (previewRef.current) revokeImages(previewRef.current.images);
      const current = runRef.current;
      if (current) revokeImages(current.picked);
    };
  }, []);

  const openCamera = useCallback(() => {
    setNotice(null);
    setCameraOpen(true);
  }, []);

  const openUploadPicker = useCallback(() => {
    setNotice(null);
    uploadTargetRef.current = "new";
    fileInputRef.current?.click();
  }, []);

  const handleAddUpload = useCallback(() => {
    setNotice(null);
    uploadTargetRef.current = "add";
    fileInputRef.current?.click();
  }, []);

  const handleFileChange = useCallback(
    (event: ChangeEvent<HTMLInputElement>) => {
      const file = event.currentTarget.files?.[0];
      event.currentTarget.value = "";
      const target = uploadTargetRef.current;
      uploadTargetRef.current = "new";
      if (!file) return;

      const check = validateImageFile(file, config.image.maxUploadBytes, language);
      if (!check.ok) {
        setNotice(check.message);
        return;
      }

      const previewUrl = URL.createObjectURL(file);
      const picked: PickedImage = {
        blob: file,
        previewUrl,
        source: "upload",
        fileName: file.name,
      };
      const current = previewRef.current;
      setNotice(null);
      if (target === "add" && current) {
        if (current.images.length >= maxImages) {
          revokePreviewUrl(previewUrl);
          setNotice(t("最多只能添加 {n} 张照片。", { n: maxImages }));
          return;
        }
        setPreview({
          ...current,
          images: [...current.images, picked],
          activeIndex: current.images.length,
        });
        return;
      }
      if (current) revokeImages(current.images);
      setPreview({ images: [picked], activeIndex: 0, highDetail: false });
    },
    [config.image.maxUploadBytes, language, maxImages, t],
  );

  const handleCameraCapture = useCallback(
    (blob: Blob) => {
      const picked: PickedImage = {
        blob,
        previewUrl: URL.createObjectURL(blob),
        source: "camera",
      };
      setNotice(null);
      const current = previewRef.current;
      if (current) {
        if (current.images.length >= maxImages) {
          revokePreviewUrl(picked.previewUrl);
          setNotice(t("最多只能添加 {n} 张照片。", { n: maxImages }));
          setCameraOpen(false);
          return;
        }
        setPreview({
          ...current,
          images: [...current.images, picked],
          activeIndex: current.images.length,
        });
      } else {
        setPreview({ images: [picked], activeIndex: 0, highDetail: false });
      }
      setCameraOpen(false);
    },
    [maxImages, t],
  );

  const handleFallbackToUpload = useCallback(() => {
    setCameraOpen(false);
    uploadTargetRef.current = previewRef.current ? "add" : "new";
    fileInputRef.current?.click();
  }, []);

  const handleCloseCamera = useCallback(() => setCameraOpen(false), []);

  const handleSelectImage = useCallback((index: number) => {
    setPreview((current) => {
      if (!current) return current;
      const activeIndex = Math.min(Math.max(index, 0), current.images.length - 1);
      return { ...current, activeIndex };
    });
  }, []);

  const handleRemoveImage = useCallback((index: number) => {
    const current = previewRef.current;
    if (!current || current.images.length <= 1) return;
    const target = current.images[index];
    if (target) revokePreviewUrl(target.previewUrl);
    const images = current.images.filter((_, itemIndex) => itemIndex !== index);
    let activeIndex = current.activeIndex;
    if (index < activeIndex) activeIndex -= 1;
    else if (index === activeIndex) activeIndex = Math.min(index, images.length - 1);
    setPreview({ ...current, images, activeIndex });
  }, []);

  const handleRetake = useCallback(() => {
    if (previewRef.current) revokeImages(previewRef.current.images);
    setPreview(null);
    setNotice(null);
  }, []);

  const handleToggleHighDetail = useCallback((value: boolean) => {
    setPreview((current) => (current ? { ...current, highDetail: value } : current));
  }, []);

  const cancelFlow = useCallback(() => {
    runIdRef.current += 1;
    if (runRef.current) revokeImages(runRef.current.picked);
    setRun(null);
    setNotice(null);
  }, []);

  const analyzeOnly = useCallback(
    async (
      runId: number,
      picked: PickedImage[],
      highDetail: boolean,
      imageDataUrls: string[],
      thumbnailDataUrl: string | undefined,
    ) => {
      setRun({ step: "analyzing", picked, highDetail, imageDataUrls, thumbnailDataUrl });
      try {
        const { result } = await trackAiUsage(apiKey, () =>
          analyzeImage({ images: imageDataUrls, context: getContext() }, { apiKey }),
        );
        if (runIdRef.current !== runId) return;
        const entry: HistoryEntry = {
          id: createId(),
          createdAt: Date.now(),
          title: result.title,
          scene: result.scene,
          result,
          imageDataUrl: imageDataUrls[0]!,
          ...(imageDataUrls.length > 1 ? { imageDataUrls } : {}),
          ...(thumbnailDataUrl ? { thumbnailDataUrl } : {}),
        };
        runIdRef.current += 1;
        revokeImages(picked);
        setRun(null);
        onAnalyzed(entry);
      } catch (error) {
        if (runIdRef.current !== runId) return;
        setRun({
          step: "error",
          picked,
          highDetail,
          imageDataUrls,
          thumbnailDataUrl,
          error: describeError(error, "analyze", language),
        });
      }
    },
    [apiKey, getContext, language, onAnalyzed],
  );

  const startFlow = useCallback(
    async (picked: PickedImage[], highDetail: boolean) => {
      const runId = runIdRef.current + 1;
      runIdRef.current = runId;
      setNotice(null);
      setPreview(null);
      setRun({ step: "analyzing", picked, highDetail, imageDataUrls: null });

      const compressed: CompressedImage[] = [];
      try {
        for (const image of picked) {
          const item = await compressImage(image.blob, {
            policy: config.image,
            highDetail,
            maxBytes: config.maxImageBytes,
          });
          if (runIdRef.current !== runId) return;
          compressed.push(item);
        }
      } catch {
        if (runIdRef.current !== runId) return;
        setRun({
          step: "error",
          picked,
          highDetail,
          imageDataUrls: null,
          error: {
            code: "COMPRESS_FAILED",
            message: t("无法读取这张图片，请换一张 JPG、PNG 或 WebP 格式的照片。"),
            retryable: false,
          },
        });
        return;
      }
      if (runIdRef.current !== runId) return;

      let thumbnailDataUrl: string | undefined;
      try {
        if (compressed[0]) {
          thumbnailDataUrl = (await createThumbnail(compressed[0].blob, THUMBNAIL_SIZE, THUMBNAIL_QUALITY)).dataUrl;
        }
      } catch {
        thumbnailDataUrl = undefined;
      }
      if (runIdRef.current !== runId) return;

      await analyzeOnly(
        runId,
        picked,
        highDetail,
        compressed.map((item) => item.dataUrl),
        thumbnailDataUrl,
      );
    },
    [analyzeOnly, config.image, config.maxImageBytes, t],
  );

  const handleConfirmPreview = useCallback(() => {
    const current = previewRef.current;
    if (!current) return;
    void startFlow(current.images, current.highDetail);
  }, [startFlow]);

  const handleRetry = useCallback(() => {
    const current = runRef.current;
    if (!current || current.step !== "error") return;
    if (current.imageDataUrls && current.imageDataUrls.length > 0) {
      const runId = runIdRef.current + 1;
      runIdRef.current = runId;
      void analyzeOnly(
        runId,
        current.picked,
        current.highDetail,
        current.imageDataUrls,
        current.thumbnailDataUrl,
      );
    } else {
      void startFlow(current.picked, current.highDetail);
    }
  }, [analyzeOnly, startFlow]);

  const handleChooseAnother = useCallback(() => {
    if (runRef.current) revokeImages(runRef.current.picked);
    setRun(null);
    setNotice(null);
  }, []);

  return (
    <div className={styles.page}>
      <header className={styles.header}>
        <div className={styles.brandRow}>
          <span className={styles.brandMark} aria-hidden="true">
            <EyeMark width={20} height={20} />
          </span>
          <span className={styles.kicker}>{t("视觉翻译 · 场景解读")}</span>
          {onLanguageChange ? (
            <select
              className={styles.languageSelect}
              aria-label={t("应用与翻译语言")}
              value={targetLanguage ?? config.defaultTargetLanguage}
              onChange={(event) => onLanguageChange(event.currentTarget.value)}
            >
              {config.targetLanguages.map((option) => (
                <option key={option.code} value={option.code}>
                  {option.label}
                </option>
              ))}
            </select>
          ) : null}
        </div>
        <h1 className={styles.appName}>Look &amp; Understand</h1>
        <p className={styles.tagline}>{t("看见什么，就理解什么。")}</p>
      </header>

      <section className={styles.hero} aria-label={t("取景示意")}>
        <button type="button" className={styles.captureButton} onClick={openCamera}>
          <span className={`${styles.brk} ${styles.brkTL}`} aria-hidden="true" />
          <span className={`${styles.brk} ${styles.brkTR}`} aria-hidden="true" />
          <span className={`${styles.brk} ${styles.brkBL}`} aria-hidden="true" />
          <span className={`${styles.brk} ${styles.brkBR}`} aria-hidden="true" />
          <span className={styles.scanBeam} aria-hidden="true" />
          <span className={styles.heroCenter}>
            <span className={styles.heroIcon} aria-hidden="true">
              <EyeMark width={44} height={44} />
            </span>
            <span className={styles.heroCenterText}>{t("对准 · 拍摄 · 理解")}</span>
            <span className={styles.heroAction}>
              <CameraIcon width={15} height={15} aria-hidden="true" />
              <span>{t("点击打开相机")}</span>
            </span>
          </span>
        </button>
        <div className={styles.heroFoot}>
          <p className={styles.heroLine}>{t("菜单 · 商品 · 药品 · 展品 · 说明书 · 标识 · 花草")}</p>
          <p className={styles.heroSub}>{t("不用选择类别，拍下后自动识别场景并解读")}</p>
        </div>
      </section>

      {!apiKey ? (
        <div className={styles.keyBanner} role="status">
          <p>{t("尚未设置 Gemini API 密钥，暂时无法分析图片。请先在设置中填写你自己的密钥。")}</p>
          {onOpenSettings ? (
            <button type="button" className={styles.keyBannerButton} onClick={onOpenSettings}>
              {t("前往设置")}
            </button>
          ) : null}
        </div>
      ) : null}

      <div className={styles.actions}>
        <button type="button" className={styles.uploadButton} onClick={openUploadPicker}>
          <span className={styles.actionIconOutline} aria-hidden="true">
            <UploadIcon width={21} height={21} />
          </span>
          <span className={styles.actionText}>
            <span className={styles.actionTitleDark}>{t("上传照片")}</span>
            <span className={styles.actionSub} aria-hidden="true">
              {t("从相册或文件选择")}
            </span>
          </span>
        </button>
        <input
          ref={fileInputRef}
          type="file"
          accept="image/*"
          className={styles.fileInput}
          aria-label={t("选择要识别的照片")}
          tabIndex={-1}
          onChange={handleFileChange}
        />
      </div>

      {notice && !preview ? (
        <p className={styles.notice} role="alert">
          {notice}
        </p>
      ) : null}

      <section className={styles.usageCard} aria-labelledby="usage-heading">
        <div className={styles.usageTop}>
          <div className={styles.usageText}>
            <h2 id="usage-heading" className={styles.usageLabel}>
              {t("今日 AI 用量 · 本机估算")}
            </h2>
            <p className={styles.usageCount}>
              {t("本浏览器今日已使用")}{" "}
              <strong className={styles.usageCountNumber}>{usage.count}</strong>{" "}
              {language === "en" && usage.count === 1 ? t("次（单数）") : t("次")}
            </p>
          </div>
          <a
            className={styles.usageLink}
            href={AI_STUDIO_RATE_LIMIT_URL}
            target="_blank"
            rel="noopener noreferrer"
          >
            {t("查看 Google AI Studio 配额")}
          </a>
        </div>
        {usage.quotaNotice ? (
          <p className={styles.usageNotice} role="status">
            {quotaNoticeText(usage.quotaNotice.kind, language)}
          </p>
        ) : null}
        <p className={styles.usageHint}>
          {t("仅粗略统计本浏览器发起的图片分析、追问与沟通卡翻译，仅供参考，不代表 Google 剩余额度；实际配额以 Google AI Studio 为准，每日配额在太平洋时间午夜重置。")}
        </p>
      </section>

      <ol className={styles.steps} aria-label={t("使用步骤")}>
        <li>
          <span className={styles.stepNum}>01</span>
          <span>{t("拍下或上传照片")}</span>
        </li>
        <li>
          <span className={styles.stepNum}>02</span>
          <span>{t("自动识别场景")}</span>
        </li>
        <li>
          <span className={styles.stepNum}>03</span>
          <span>{t("翻译并解读信息")}</span>
        </li>
      </ol>

      {history.length > 0 ? (
        <section className={styles.recent} aria-labelledby="recent-heading">
          <div className={styles.recentHead}>
            <h2 id="recent-heading" className={styles.recentTitle}>
              {t("最近识别")}
            </h2>
            <span className={styles.recentCount}>{t("共 {n} 条 · 仅保存在本机", { n: history.length })}</span>
          </div>
          <HistoryList entries={history.slice(0, 3)} onSelect={onSelectEntry} />
        </section>
      ) : null}

      <p className={styles.footNote}>{t("AI 生成内容可能存在误差，重要信息请以实物说明或专业人士意见为准。")}</p>

      {cameraOpen ? (
        <CameraCapture
          policy={config.image}
          onCapture={handleCameraCapture}
          onClose={handleCloseCamera}
          onFallbackToUpload={handleFallbackToUpload}
        />
      ) : null}

      {preview && !cameraOpen && !run ? (
        <PreviewSheet
          images={preview.images}
          activeIndex={preview.activeIndex}
          highDetail={preview.highDetail}
          policy={config.image}
          maxImages={maxImages}
          notice={notice}
          onSelectImage={handleSelectImage}
          onRemoveImage={handleRemoveImage}
          onAddCamera={openCamera}
          onAddUpload={handleAddUpload}
          onToggleHighDetail={handleToggleHighDetail}
          onRetake={handleRetake}
          onConfirm={handleConfirmPreview}
          onClose={handleRetake}
        />
      ) : null}

      {run?.step === "analyzing" ? (
        <AnalyzingView
          imageSrc={run.imageDataUrls?.[0] ?? run.picked[0]?.previewUrl ?? ""}
          imageCount={run.picked.length}
          phase={run.imageDataUrls ? "analyzing" : "preparing"}
          onCancel={cancelFlow}
          onChooseAnother={cancelFlow}
        />
      ) : null}

      {run?.step === "error" ? (
        <AnalyzingView
          imageSrc={run.imageDataUrls?.[0] ?? run.picked[0]?.previewUrl ?? ""}
          imageCount={run.picked.length}
          phase="error"
          error={run.error}
          onRetry={handleRetry}
          onChooseAnother={handleChooseAnother}
          onOpenSettings={onOpenSettings}
        />
      ) : null}
    </div>
  );
}
