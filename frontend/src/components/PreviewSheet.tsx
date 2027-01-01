import type { ImagePolicy } from "@look-understand/shared";
import { CloseIcon } from "./Icons";
import { Toggle } from "./Toggle";
import styles from "./PreviewSheet.module.css";

export interface PreviewSheetProps {
  previewUrl: string;
  source: "camera" | "upload";
  fileName?: string;
  highDetail: boolean;
  policy: ImagePolicy;
  onToggleHighDetail: (value: boolean) => void;
  onRetake: () => void;
  onConfirm: () => void;
  onClose: () => void;
}

/** Bottom-sheet shown after taking/choosing a photo, with the "文字增强（高清）" option. */
export function PreviewSheet({
  previewUrl,
  source,
  fileName,
  highDetail,
  policy,
  onToggleHighDetail,
  onRetake,
  onConfirm,
  onClose,
}: PreviewSheetProps) {
  const sourceLabel = source === "camera" ? "刚拍摄的照片" : fileName || "已选择的图片";
  return (
    <div className={styles.backdrop} onClick={onClose}>
      <div
        className={styles.sheet}
        role="dialog"
        aria-modal="true"
        aria-label="确认图片"
        onClick={(event) => event.stopPropagation()}
      >
        <div className={styles.grabber} aria-hidden="true" />
        <header className={styles.header}>
          <h2 className={styles.title}>确认图片</h2>
          <button type="button" className={styles.close} onClick={onClose} aria-label="关闭预览">
            <CloseIcon width={20} height={20} />
          </button>
        </header>

        <div className={styles.preview}>
          <img src={previewUrl} alt="待识别的图片预览" />
        </div>
        <p className={styles.meta}>
          {sourceLabel} · {highDetail ? "高清模式" : "标准模式"}
        </p>

        <div className={styles.option}>
          <Toggle
            label="文字增强（高清）"
            compact
            checked={highDetail}
            onChange={onToggleHighDetail}
            description={
              highDetail
                ? `长边保留至 ${policy.highDetailMaxDimension}px，适合菜单小字、说明书、药品标签；上传会稍慢。`
                : `长边压缩至约 ${policy.defaultMaxDimension}px，上传更快；小字看不清时可开启。`
            }
          />
        </div>

        <div className={styles.actions}>
          <button type="button" className={styles.secondaryButton} onClick={onRetake}>
            重新选择
          </button>
          <button type="button" className={styles.primaryButton} onClick={onConfirm}>
            开始分析
          </button>
        </div>
      </div>
    </div>
  );
}
