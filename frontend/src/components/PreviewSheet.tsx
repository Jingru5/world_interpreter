import type { ImagePolicy } from "@look-understand/shared";
import { CameraIcon, CloseIcon, TrashIcon, UploadIcon } from "./Icons";
import { Toggle } from "./Toggle";
import styles from "./PreviewSheet.module.css";

export interface PreviewImageInfo {
  previewUrl: string;
  source: "camera" | "upload";
  fileName?: string;
}

export interface PreviewSheetProps {
  images: PreviewImageInfo[];
  activeIndex: number;
  highDetail: boolean;
  policy: ImagePolicy;
  maxImages: number;
  notice?: string | null;
  onSelectImage: (index: number) => void;
  onRemoveImage: (index: number) => void;
  onAddCamera: () => void;
  onAddUpload: () => void;
  onToggleHighDetail: (value: boolean) => void;
  onRetake: () => void;
  onConfirm: () => void;
  onClose: () => void;
}

/** Bottom-sheet shown after taking/choosing up to 4 photos, with multi-photo and HD options. */
export function PreviewSheet({
  images,
  activeIndex,
  highDetail,
  policy,
  maxImages,
  notice,
  onSelectImage,
  onRemoveImage,
  onAddCamera,
  onAddUpload,
  onToggleHighDetail,
  onRetake,
  onConfirm,
  onClose,
}: PreviewSheetProps) {
  const safeIndex = activeIndex >= 0 && activeIndex < images.length ? activeIndex : 0;
  const current = images[safeIndex] ?? images[0];
  if (!current) return null;
  const sourceLabel = current.source === "camera" ? "刚拍摄的照片" : current.fileName || "已选择的图片";
  const modeLabel = highDetail ? "高清模式" : "标准模式";
  const meta =
    images.length > 1
      ? `第 ${safeIndex + 1} / ${images.length} 张 · ${sourceLabel} · ${modeLabel}`
      : `${sourceLabel} · ${modeLabel}`;
  const canAdd = images.length < maxImages;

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
          <img src={current.previewUrl} alt="待识别的图片预览" />
        </div>
        <p className={styles.meta}>{meta}</p>

        {images.length > 1 ? (
          <div className={styles.thumbSection}>
            <div className={styles.thumbs} role="group" aria-label="已选照片">
              {images.map((image, index) => (
                <button
                  key={`${index}-${image.previewUrl}`}
                  type="button"
                  className={`${styles.thumb} ${index === safeIndex ? styles.thumbActive : ""}`}
                  onClick={() => onSelectImage(index)}
                  aria-label={`查看第 ${index + 1} 张`}
                  aria-current={index === safeIndex ? "true" : undefined}
                >
                  <img src={image.previewUrl} alt="" />
                  <span aria-hidden="true">{index + 1}</span>
                </button>
              ))}
            </div>
            <button
              type="button"
              className={styles.deleteButton}
              onClick={() => onRemoveImage(safeIndex)}
            >
              <TrashIcon width={15} height={15} />
              <span>删除这张照片</span>
            </button>
          </div>
        ) : null}

        {notice ? (
          <p className={styles.notice} role="alert">
            {notice}
          </p>
        ) : null}

        {canAdd ? (
          <div className={styles.addSection}>
            <div className={styles.addRow}>
              <button type="button" className={styles.addButton} onClick={onAddCamera}>
                <CameraIcon width={18} height={18} />
                <span>继续拍照</span>
              </button>
              <button type="button" className={styles.addButton} onClick={onAddUpload}>
                <UploadIcon width={18} height={18} />
                <span>从相册添加</span>
              </button>
            </div>
            <p className={styles.addHint}>
              可加拍背面、配料表或下一页（{images.length} / {maxImages} 张）
            </p>
          </div>
        ) : (
          <p className={styles.addHint}>已达到最多 {maxImages} 张照片</p>
        )}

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
            {images.length > 1 ? `开始分析（${images.length} 张）` : "开始分析"}
          </button>
        </div>
      </div>
    </div>
  );
}
