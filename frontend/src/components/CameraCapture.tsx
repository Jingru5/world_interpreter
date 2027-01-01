import type { ImagePolicy } from "@look-understand/shared";
import { useEffect, useRef, useState } from "react";
import { useI18n } from "../i18n";
import { captureVideoFrame } from "../lib/image/compress";
import { CloseIcon, SwitchCameraIcon } from "./Icons";
import styles from "./CameraCapture.module.css";

export interface CameraCaptureProps {
  policy: ImagePolicy;
  onCapture: (blob: Blob) => void;
  onClose: () => void;
  onFallbackToUpload: () => void;
}

type CameraStatus = "starting" | "ready" | "error";
type FacingMode = "environment" | "user";

function describeCameraError(error: unknown, t: (source: string) => string): string {
  const name = (error as { name?: string } | null)?.name ?? "";
  if (name === "NotAllowedError" || name === "SecurityError" || name === "PermissionDeniedError") {
    return t("相机权限被拒绝。请在浏览器设置中允许使用相机，或改用“上传照片”。");
  }
  if (name === "NotFoundError" || name === "DevicesNotFoundError") {
    return t("没有找到可用的相机，请改用“上传照片”。");
  }
  if (name === "NotReadableError" || name === "TrackStartError") {
    return t("相机似乎正被其他应用占用，请关闭其他应用后重试，或改用“上传照片”。");
  }
  return t("无法打开相机，请改用“上传照片”。");
}

/** Full-screen rear-camera viewfinder built on getUserMedia. Stops all tracks on unmount. */
export function CameraCapture({ policy, onCapture, onClose, onFallbackToUpload }: CameraCaptureProps) {
  const { t } = useI18n();
  const videoRef = useRef<HTMLVideoElement>(null);
  const [facing, setFacing] = useState<FacingMode>("environment");
  const [status, setStatus] = useState<CameraStatus>("starting");
  const [error, setError] = useState<string | null>(null);
  const [capturing, setCapturing] = useState(false);

  useEffect(() => {
    let cancelled = false;
    let stream: MediaStream | null = null;
    setStatus("starting");
    setError(null);

    const start = async () => {
      if (typeof navigator === "undefined" || !navigator.mediaDevices?.getUserMedia) {
        setStatus("error");
        setError(t("当前浏览器无法使用相机，请改用“上传照片”。"));
        return;
      }
      try {
        stream = await navigator.mediaDevices.getUserMedia({
          audio: false,
          video: {
            facingMode: { ideal: facing },
            width: { ideal: 1920 },
            height: { ideal: 1080 },
          },
        });
        if (cancelled) {
          stream.getTracks().forEach((track) => track.stop());
          return;
        }
        const video = videoRef.current;
        if (video) {
          video.srcObject = stream;
          try {
            await video.play();
          } catch {
            // Autoplay can be rejected in some webviews; the stream is still attached.
          }
        }
        if (!cancelled) setStatus("ready");
      } catch (err) {
        if (cancelled) return;
        setStatus("error");
        setError(describeCameraError(err, t));
      }
    };
    void start();

    return () => {
      cancelled = true;
      if (stream) stream.getTracks().forEach((track) => track.stop());
      const video = videoRef.current;
      if (video) video.srcObject = null;
    };
  }, [facing, t]);

  const handleCapture = async () => {
    const video = videoRef.current;
    if (!video || capturing) return;
    setError(null);
    if (!video.videoWidth || !video.videoHeight) {
      setError(t("相机画面尚未准备好，请稍候再试。"));
      return;
    }
    setCapturing(true);
    try {
      const blob = await captureVideoFrame(video, {
        maxDimension: policy.highDetailMaxDimension,
        quality: policy.cameraJpegQuality,
      });
      onCapture(blob);
    } catch {
      setError(t("拍照失败，请重试，或改用“上传照片”。"));
    } finally {
      setCapturing(false);
    }
  };

  return (
    <div className={styles.overlay} role="dialog" aria-modal="true" aria-label={t("拍照")}>
      <video ref={videoRef} className={styles.video} playsInline muted autoPlay />

      <div className={styles.topBar}>
        <button type="button" className={styles.iconButton} onClick={onClose} aria-label={t("关闭相机")}>
          <CloseIcon />
        </button>
        <span className={styles.topLabel}>{t("拍照识别")}</span>
        <button
          type="button"
          className={styles.iconButton}
          onClick={() => setFacing((current) => (current === "environment" ? "user" : "environment"))}
          aria-label={t("切换摄像头")}
          disabled={status === "starting"}
        >
          <SwitchCameraIcon />
        </button>
      </div>

      {status === "ready" ? (
        <div className={styles.guide} aria-hidden="true">
          <span className={`${styles.corner} ${styles.cornerTL}`} />
          <span className={`${styles.corner} ${styles.cornerTR}`} />
          <span className={`${styles.corner} ${styles.cornerBL}`} />
          <span className={`${styles.corner} ${styles.cornerBR}`} />
        </div>
      ) : null}

      {status === "starting" ? (
        <div className={styles.centerNote} aria-live="polite">
          {t("正在打开相机…")}
        </div>
      ) : null}

      {error && status !== "error" ? (
        <p className={styles.toast} role="alert">
          {error}
        </p>
      ) : null}

      <div className={styles.bottomBar}>
        {status === "error" ? (
          <div className={styles.errorPanel} role="alert">
            <p className={styles.errorText}>{error}</p>
            <div className={styles.errorActions}>
              <button type="button" className={styles.primaryButton} onClick={onFallbackToUpload}>
                {t("改用上传照片")}
              </button>
              <button type="button" className={styles.ghostButton} onClick={onClose}>
                {t("返回")}
              </button>
            </div>
          </div>
        ) : (
          <>
            <p className={styles.hint}>{t("将需要识别的内容放入取景框，保持稳定后拍照")}</p>
            <div className={styles.controls}>
              <span className={styles.controlSide} />
              <button
                type="button"
                className={styles.shutter}
                onClick={() => void handleCapture()}
                disabled={status !== "ready" || capturing}
                aria-label={t("拍照")}
              >
                <span className={styles.shutterInner} />
              </button>
              <span className={styles.controlSide} />
            </div>
          </>
        )}
      </div>
    </div>
  );
}
