import type { ImagePolicy } from "@look-understand/shared";

export interface Size {
  width: number;
  height: number;
}

/**
 * Scales (width, height) down so the longest side is at most maxDimension.
 * Images that already fit are never upscaled.
 */
export function computeTargetSize(width: number, height: number, maxDimension: number): Size {
  if (!Number.isFinite(width) || !Number.isFinite(height) || width <= 0 || height <= 0) {
    throw new Error("Invalid image dimensions");
  }
  const w = Math.max(1, Math.round(width));
  const h = Math.max(1, Math.round(height));
  const longest = Math.max(w, h);
  if (longest <= maxDimension) return { width: w, height: h };
  const scale = maxDimension / longest;
  return {
    width: Math.min(maxDimension, Math.max(1, Math.round(w * scale))),
    height: Math.min(maxDimension, Math.max(1, Math.round(h * scale))),
  };
}

interface DecodedImage {
  source: CanvasImageSource;
  width: number;
  height: number;
  release: () => void;
}

function loadHtmlImage(url: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const image = new Image();
    image.decoding = "async";
    image.onload = () => resolve(image);
    image.onerror = () => reject(new Error("Image could not be decoded"));
    image.src = url;
  });
}

async function decodeImage(blob: Blob): Promise<DecodedImage> {
  if (typeof createImageBitmap === "function") {
    try {
      const bitmap = await createImageBitmap(blob, { imageOrientation: "from-image" });
      return {
        source: bitmap,
        width: bitmap.width,
        height: bitmap.height,
        release: () => bitmap.close(),
      };
    } catch {
      // Fall back to <img> decoding below (e.g. older browsers).
    }
  }
  const url = URL.createObjectURL(blob);
  try {
    const image = await loadHtmlImage(url);
    const width = image.naturalWidth || image.width;
    const height = image.naturalHeight || image.height;
    if (!width || !height) throw new Error("Image has no dimensions");
    return { source: image, width, height, release: () => URL.revokeObjectURL(url) };
  } catch (error) {
    URL.revokeObjectURL(url);
    throw error;
  }
}

export function canvasToBlob(
  canvas: HTMLCanvasElement,
  type: string = "image/jpeg",
  quality?: number,
): Promise<Blob> {
  return new Promise((resolve, reject) => {
    canvas.toBlob(
      (blob) => {
        if (blob) resolve(blob);
        else reject(new Error("Canvas encoding failed"));
      },
      type,
      quality,
    );
  });
}

export function blobToDataUrl(blob: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === "string") resolve(reader.result);
      else reject(new Error("Could not read blob as data URL"));
    };
    reader.onerror = () => reject(reader.error ?? new Error("Could not read blob"));
    reader.readAsDataURL(blob);
  });
}

/** Draws the source on a white canvas (JPEG has no alpha channel) at the given size. */
function drawToCanvas(source: CanvasImageSource, width: number, height: number): HTMLCanvasElement {
  const canvas = document.createElement("canvas");
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext("2d");
  if (!ctx) throw new Error("2D canvas is not available");
  ctx.fillStyle = "#ffffff";
  ctx.fillRect(0, 0, width, height);
  ctx.imageSmoothingEnabled = true;
  ctx.imageSmoothingQuality = "high";
  ctx.drawImage(source, 0, 0, width, height);
  return canvas;
}

export interface CompressImageOptions {
  policy: ImagePolicy;
  /** "文字增强（高清）" mode: larger dimension and higher JPEG quality for small text. */
  highDetail: boolean;
  /** Hard cap for the encoded JPEG (defaults to 3 MB, the backend limit). */
  maxBytes?: number;
}

export interface CompressedImage {
  dataUrl: string;
  blob: Blob;
  width: number;
  height: number;
  byteLength: number;
}

/**
 * Compresses an image to JPEG, capped at 1280px (or 2048px in high-detail mode).
 * Quality is reduced step by step when the encoded file is still above maxBytes.
 */
export async function compressImage(blob: Blob, options: CompressImageOptions): Promise<CompressedImage> {
  const { policy, highDetail } = options;
  const maxDimension = highDetail ? policy.highDetailMaxDimension : policy.defaultMaxDimension;
  const maxBytes = Math.max(50_000, options.maxBytes ?? 3_000_000);
  let quality = highDetail ? policy.highDetailJpegQuality : policy.jpegQuality;

  const decoded = await decodeImage(blob);
  try {
    let target = computeTargetSize(decoded.width, decoded.height, maxDimension);
    let encoded: Blob | null = null;

    for (let attempt = 0; attempt < 6; attempt += 1) {
      const canvas = drawToCanvas(decoded.source, target.width, target.height);
      const out = await canvasToBlob(canvas, "image/jpeg", quality);
      if (out.size <= maxBytes) {
        encoded = out;
        break;
      }
      if (quality > 0.5) {
        quality = Math.max(0.5, Math.round((quality - 0.1) * 100) / 100);
      } else {
        const longest = Math.max(target.width, target.height);
        target = computeTargetSize(target.width, target.height, Math.max(64, Math.round(longest * 0.8)));
        quality = 0.7;
      }
      if (attempt === 5) encoded = out;
    }
    if (!encoded) throw new Error("JPEG encoding failed");

    const dataUrl = await blobToDataUrl(encoded);
    return {
      dataUrl,
      blob: encoded,
      width: target.width,
      height: target.height,
      byteLength: encoded.size,
    };
  } finally {
    decoded.release();
  }
}

export interface ThumbnailResult {
  dataUrl: string;
  width: number;
  height: number;
}

/** Creates a small JPEG data URL used in the history list. */
export async function createThumbnail(blob: Blob, maxSize = 320, quality = 0.72): Promise<ThumbnailResult> {
  const decoded = await decodeImage(blob);
  try {
    const target = computeTargetSize(decoded.width, decoded.height, maxSize);
    const canvas = drawToCanvas(decoded.source, target.width, target.height);
    const out = await canvasToBlob(canvas, "image/jpeg", quality);
    return { dataUrl: await blobToDataUrl(out), width: target.width, height: target.height };
  } finally {
    decoded.release();
  }
}

/** Captures a frame from a live <video> element as a JPEG blob (camera shutter). */
export async function captureVideoFrame(
  video: Pick<HTMLVideoElement, "videoWidth" | "videoHeight"> & CanvasImageSource,
  options: { maxDimension: number; quality: number },
): Promise<Blob> {
  const target = computeTargetSize(video.videoWidth, video.videoHeight, options.maxDimension);
  const canvas = drawToCanvas(video, target.width, target.height);
  return canvasToBlob(canvas, "image/jpeg", options.quality);
}
