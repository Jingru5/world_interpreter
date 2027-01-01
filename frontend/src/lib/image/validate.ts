import { translate } from "../../i18n/translate";

/** Client-side checks applied to gallery files before previewing. */

const ALLOWED_MIME_TYPES = new Set([
  "image/jpeg",
  "image/jpg",
  "image/png",
  "image/webp",
  "image/avif",
  "image/heic",
  "image/heif",
  "image/gif",
]);

const ALLOWED_EXTENSIONS = /\.(jpe?g|png|webp|avif|heic|heif|gif)$/i;

export type ImageFileCheck = { ok: true } | { ok: false; message: string };

export function validateImageFile(
  file: Pick<File, "type" | "size" | "name">,
  maxBytes: number,
  language: string = "zh-CN",
): ImageFileCheck {
  const type = (file.type || "").toLowerCase();
  const looksLikeImage = type ? ALLOWED_MIME_TYPES.has(type) : ALLOWED_EXTENSIONS.test(file.name || "");
  if (!looksLikeImage) {
    return { ok: false, message: translate("请选择 JPG、PNG 或 WebP 格式的图片。", undefined, language) };
  }
  if (file.size <= 0) {
    return { ok: false, message: translate("图片文件为空，请重新选择。", undefined, language) };
  }
  if (file.size > maxBytes) {
    const limitMb = Math.max(1, Math.round(maxBytes / (1024 * 1024)));
    return {
      ok: false,
      message: translate(
        "图片文件过大（超过 {limit} MB），请选择较小的图片。",
        { limit: limitMb },
        language,
      ),
    };
  }
  return { ok: true };
}
