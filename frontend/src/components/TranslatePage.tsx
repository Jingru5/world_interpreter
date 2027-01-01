import type { PublicConfig, UserContext } from "@look-understand/shared";
import { useCallback, useEffect, useRef, useState, type ChangeEvent } from "react";
import { useDailyUsage } from "../hooks/useDailyUsage";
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
}

interface PickedImage {
  blob: Blob;
  previewUrl: string;
  source: "camera" | "upload";
  fileName?: string;
}

type Flow =
  | { step: "idle" }
  | { step: "camera" }
  | { step: "preview"; picked: PickedImage; highDetail: boolean }
  | {
      step: "analyzing";
      picked: PickedImage;
      highDetail: boolean;
      imageDataUrl: string | null;
      thumbnailDataUrl?: string;
    }
  | {
      step: "error";
      picked: PickedImage;
      highDetail: boolean;
      imageDataUrl: string | null;
      thumbnailDataUrl?: string;
      error: UserFacingError;
    };

function revokePreview(picked: PickedImage): void {
  try {
    if (picked.previewUrl.startsWith("blob:") && typeof URL.revokeObjectURL === "function") {
      URL.revokeObjectURL(picked.previewUrl);
    }
  } catch {
    // ignore
  }
}

const THUMBNAIL_SIZE = 320;
const THUMBNAIL_QUALITY = 0.72;

/** Landing tab: hero → camera/upload → preview → analyzing; saved results open in ResultView. */
export function TranslatePage({
  config,
  apiKey,
  getContext,
  history,
  onSelectEntry,
  onAnalyzed,
  onOpenSettings,
}: TranslatePageProps) {
  const [flow, setFlow] = useState<Flow>({ step: "idle" });
  const [notice, setNotice] = useState<string | null>(null);
  const usage = useDailyUsage();
  const fileInputRef = useRef<HTMLInputElement>(null);
  const runIdRef = useRef(0);
  const flowRef = useRef<Flow>(flow);
  flowRef.current = flow;

  const overlayOpen = flow.step !== "idle";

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
      const current = flowRef.current;
      if (current.step !== "idle" && current.step !== "camera") revokePreview(current.picked);
    };
  }, []);

  const openCamera = useCallback(() => {
    setNotice(null);
    setFlow({ step: "camera" });
  }, []);

  const openUploadPicker = useCallback(() => {
    setNotice(null);
    fileInputRef.current?.click();
  }, []);

  const handleFileChange = useCallback(
    (event: ChangeEvent<HTMLInputElement>) => {
      const file = event.currentTarget.files?.[0];
      event.currentTarget.value = "";
      if (!file) return;
      const check = validateImageFile(file, config.image.maxUploadBytes);
      if (!check.ok) {
        setNotice(check.message);
        return;
      }
      setNotice(null);
      const previewUrl = URL.createObjectURL(file);
      setFlow({
        step: "preview",
        picked: { blob: file, previewUrl, source: "upload", fileName: file.name },
        highDetail: false,
      });
    },
    [config.image.maxUploadBytes],
  );

  const handleCameraCapture = useCallback((blob: Blob) => {
    const previewUrl = URL.createObjectURL(blob);
    setFlow({
      step: "preview",
      picked: { blob, previewUrl, source: "camera" },
      highDetail: false,
    });
  }, []);

  const handleFallbackToUpload = useCallback(() => {
    setFlow({ step: "idle" });
    fileInputRef.current?.click();
  }, []);

  const handleCloseCamera = useCallback(() => setFlow({ step: "idle" }), []);

  const handleRetake = useCallback(() => {
    const current = flowRef.current;
    if (current.step === "preview") revokePreview(current.picked);
    setFlow({ step: "idle" });
  }, []);

  const handleToggleHighDetail = useCallback((value: boolean) => {
    setFlow((previous) => (previous.step === "preview" ? { ...previous, highDetail: value } : previous));
  }, []);

  const cancelFlow = useCallback(() => {
    runIdRef.current += 1;
    const current = flowRef.current;
    if (current.step !== "idle" && current.step !== "camera") revokePreview(current.picked);
    setFlow({ step: "idle" });
  }, []);

  const analyzeOnly = useCallback(
    async (
      runId: number,
      picked: PickedImage,
      highDetail: boolean,
      imageDataUrl: string,
      thumbnailDataUrl: string | undefined,
    ) => {
      setFlow({ step: "analyzing", picked, highDetail, imageDataUrl, thumbnailDataUrl });
      try {
        const { result } = await trackAiUsage(apiKey, () =>
          analyzeImage({ image: imageDataUrl, context: getContext() }, { apiKey }),
        );
        if (runIdRef.current !== runId) return;
        const entry: HistoryEntry = {
          id: createId(),
          createdAt: Date.now(),
          title: result.title,
          scene: result.scene,
          result,
          imageDataUrl,
          ...(thumbnailDataUrl ? { thumbnailDataUrl } : {}),
        };
        runIdRef.current += 1;
        revokePreview(picked);
        setFlow({ step: "idle" });
        onAnalyzed(entry);
      } catch (error) {
        if (runIdRef.current !== runId) return;
        setFlow({
          step: "error",
          picked,
          highDetail,
          imageDataUrl,
          thumbnailDataUrl,
          error: describeError(error, "analyze"),
        });
      }
    },
    [apiKey, getContext, onAnalyzed],
  );

  const startFlow = useCallback(
    async (picked: PickedImage, highDetail: boolean) => {
      const runId = runIdRef.current + 1;
      runIdRef.current = runId;
      setNotice(null);
      setFlow({ step: "analyzing", picked, highDetail, imageDataUrl: null });

      let compressed: CompressedImage;
      try {
        compressed = await compressImage(picked.blob, {
          policy: config.image,
          highDetail,
          maxBytes: config.maxImageBytes,
        });
      } catch {
        if (runIdRef.current !== runId) return;
        setFlow({
          step: "error",
          picked,
          highDetail,
          imageDataUrl: null,
          error: {
            code: "COMPRESS_FAILED",
            message: "无法读取这张图片，请换一张 JPG、PNG 或 WebP 格式的照片。",
            retryable: false,
          },
        });
        return;
      }
      if (runIdRef.current !== runId) return;

      let thumbnailDataUrl: string | undefined;
      try {
        thumbnailDataUrl = (await createThumbnail(compressed.blob, THUMBNAIL_SIZE, THUMBNAIL_QUALITY)).dataUrl;
      } catch {
        thumbnailDataUrl = undefined;
      }
      if (runIdRef.current !== runId) return;

      await analyzeOnly(runId, picked, highDetail, compressed.dataUrl, thumbnailDataUrl);
    },
    [analyzeOnly, config.image, config.maxImageBytes],
  );

  const handleRetry = useCallback(() => {
    const current = flowRef.current;
    if (current.step !== "error") return;
    if (current.imageDataUrl) {
      const runId = runIdRef.current + 1;
      runIdRef.current = runId;
      void analyzeOnly(runId, current.picked, current.highDetail, current.imageDataUrl, current.thumbnailDataUrl);
    } else {
      void startFlow(current.picked, current.highDetail);
    }
  }, [analyzeOnly, startFlow]);

  const handleChooseAnother = useCallback(() => {
    const current = flowRef.current;
    if (current.step === "error") revokePreview(current.picked);
    setFlow({ step: "idle" });
  }, []);

  return (
    <div className={styles.page}>
      <header className={styles.header}>
        <div className={styles.brandRow}>
          <span className={styles.brandMark} aria-hidden="true">
            <EyeMark width={20} height={20} />
          </span>
          <span className={styles.kicker}>视觉翻译 · 场景解读</span>
        </div>
        <h1 className={styles.appName}>Look &amp; Understand</h1>
        <p className={styles.tagline}>看见什么，就理解什么。</p>
      </header>

      <section className={styles.hero} aria-label="取景示意">
        <div className={styles.viewfinder} aria-hidden="true">
          <span className={`${styles.brk} ${styles.brkTL}`} />
          <span className={`${styles.brk} ${styles.brkTR}`} />
          <span className={`${styles.brk} ${styles.brkBL}`} />
          <span className={`${styles.brk} ${styles.brkBR}`} />
          <span className={styles.scanBeam} />
          <div className={styles.heroCenter}>
            <EyeMark width={44} height={44} />
            <span className={styles.heroCenterText}>对准 · 拍摄 · 理解</span>
          </div>
        </div>
        <div className={styles.heroFoot}>
          <p className={styles.heroLine}>菜单 · 商品 · 药品 · 展品 · 说明书 · 标识 · 花草</p>
          <p className={styles.heroSub}>不用选择类别，拍下后自动识别场景并解读</p>
        </div>
      </section>

      {!apiKey ? (
        <div className={styles.keyBanner} role="status">
          <p>尚未设置 Gemini API 密钥，暂时无法分析图片。请先在设置中填写你自己的密钥。</p>
          {onOpenSettings ? (
            <button type="button" className={styles.keyBannerButton} onClick={onOpenSettings}>
              前往设置
            </button>
          ) : null}
        </div>
      ) : null}

      <div className={styles.actions}>
        <button type="button" className={styles.cameraButton} onClick={openCamera}>
          <span className={styles.actionIcon} aria-hidden="true">
            <CameraIcon width={22} height={22} />
          </span>
          <span className={styles.actionText}>
            <span className={styles.actionTitle}>拍照</span>
            <span className={styles.actionSub} aria-hidden="true">
              打开相机对准目标
            </span>
          </span>
        </button>
        <button type="button" className={styles.uploadButton} onClick={openUploadPicker}>
          <span className={styles.actionIconOutline} aria-hidden="true">
            <UploadIcon width={21} height={21} />
          </span>
          <span className={styles.actionText}>
            <span className={styles.actionTitleDark}>上传照片</span>
            <span className={styles.actionSub} aria-hidden="true">
              从相册或文件选择
            </span>
          </span>
        </button>
        <input
          ref={fileInputRef}
          type="file"
          accept="image/*"
          className={styles.fileInput}
          aria-label="选择要识别的照片"
          tabIndex={-1}
          onChange={handleFileChange}
        />
      </div>

      {notice ? (
        <p className={styles.notice} role="alert">
          {notice}
        </p>
      ) : null}

      <section className={styles.usageCard} aria-labelledby="usage-heading">
        <div className={styles.usageTop}>
          <div className={styles.usageText}>
            <h2 id="usage-heading" className={styles.usageLabel}>
              今日 AI 用量 · 本机估算
            </h2>
            <p className={styles.usageCount}>
              本浏览器今日已使用{" "}
              <strong className={styles.usageCountNumber}>{usage.count}</strong> 次
            </p>
          </div>
          <a
            className={styles.usageLink}
            href={AI_STUDIO_RATE_LIMIT_URL}
            target="_blank"
            rel="noopener noreferrer"
          >
            查看 Google AI Studio 配额
          </a>
        </div>
        {usage.quotaNotice ? (
          <p className={styles.usageNotice} role="status">
            {quotaNoticeText(usage.quotaNotice.kind)}
          </p>
        ) : null}
        <p className={styles.usageHint}>
          仅粗略统计本浏览器发起的图片分析与追问，仅供参考，不代表 Google 剩余额度；实际配额以 Google
          AI Studio 为准，每日配额在太平洋时间午夜重置。
        </p>
      </section>

      <ol className={styles.steps} aria-label="使用步骤">
        <li>
          <span className={styles.stepNum}>01</span>
          <span>拍下或上传照片</span>
        </li>
        <li>
          <span className={styles.stepNum}>02</span>
          <span>自动识别场景</span>
        </li>
        <li>
          <span className={styles.stepNum}>03</span>
          <span>翻译并解读信息</span>
        </li>
      </ol>

      {history.length > 0 ? (
        <section className={styles.recent} aria-labelledby="recent-heading">
          <div className={styles.recentHead}>
            <h2 id="recent-heading" className={styles.recentTitle}>
              最近识别
            </h2>
            <span className={styles.recentCount}>共 {history.length} 条 · 仅保存在本机</span>
          </div>
          <HistoryList entries={history.slice(0, 3)} onSelect={onSelectEntry} />
        </section>
      ) : null}

      <p className={styles.footNote}>AI 生成内容可能存在误差，重要信息请以实物说明或专业人士意见为准。</p>

      {flow.step === "camera" ? (
        <CameraCapture
          policy={config.image}
          onCapture={handleCameraCapture}
          onClose={handleCloseCamera}
          onFallbackToUpload={handleFallbackToUpload}
        />
      ) : null}

      {flow.step === "preview" ? (
        <PreviewSheet
          previewUrl={flow.picked.previewUrl}
          source={flow.picked.source}
          fileName={flow.picked.fileName}
          highDetail={flow.highDetail}
          policy={config.image}
          onToggleHighDetail={handleToggleHighDetail}
          onRetake={handleRetake}
          onConfirm={() => void startFlow(flow.picked, flow.highDetail)}
          onClose={handleRetake}
        />
      ) : null}

      {flow.step === "analyzing" ? (
        <AnalyzingView
          imageSrc={flow.imageDataUrl ?? flow.picked.previewUrl}
          phase={flow.imageDataUrl ? "analyzing" : "preparing"}
          onCancel={cancelFlow}
          onChooseAnother={cancelFlow}
        />
      ) : null}

      {flow.step === "error" ? (
        <AnalyzingView
          imageSrc={flow.imageDataUrl ?? flow.picked.previewUrl}
          phase="error"
          error={flow.error}
          onRetry={handleRetry}
          onChooseAnother={handleChooseAnother}
          onOpenSettings={onOpenSettings}
        />
      ) : null}
    </div>
  );
}
