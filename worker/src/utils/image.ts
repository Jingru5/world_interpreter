export const ALLOWED_IMAGE_MIME_TYPES = ["image/jpeg", "image/png", "image/webp"] as const;

export type AllowedImageMimeType = (typeof ALLOWED_IMAGE_MIME_TYPES)[number];

export interface ParsedImage {
  mimeType: AllowedImageMimeType;
  /** Base64 payload without the data URL prefix. */
  base64: string;
  byteLength: number;
}

const DATA_URL_PATTERN = /^data:(image\/(?:jpeg|png|webp));base64,([A-Za-z0-9+/]+={0,2})$/;

function hasMagicBytes(mimeType: AllowedImageMimeType, head: string): boolean {
  const byte = (index: number): number => head.charCodeAt(index);
  switch (mimeType) {
    case "image/jpeg":
      return byte(0) === 0xff && byte(1) === 0xd8 && byte(2) === 0xff;
    case "image/png":
      return (
        byte(0) === 0x89 &&
        byte(1) === 0x50 &&
        byte(2) === 0x4e &&
        byte(3) === 0x47 &&
        byte(4) === 0x0d &&
        byte(5) === 0x0a &&
        byte(6) === 0x1a &&
        byte(7) === 0x0a
      );
    case "image/webp":
      return head.slice(0, 4) === "RIFF" && head.slice(8, 12) === "WEBP";
  }
}

/**
 * Validates and parses a base64 image data URL (JPEG, PNG, WebP).
 * Returns null for malformed input, unsupported types, or mismatched magic bytes.
 */
export function parseImageDataUrl(value: unknown): ParsedImage | null {
  if (typeof value !== "string") return null;
  if (value.length < 64 || value.length > 12_000_000) return null;
  const match = DATA_URL_PATTERN.exec(value);
  if (!match) return null;

  const mimeType = match[1] as AllowedImageMimeType;
  const base64 = match[2];
  if (!base64 || base64.length % 4 !== 0) return null;

  const padding = base64.endsWith("==") ? 2 : base64.endsWith("=") ? 1 : 0;
  const byteLength = (base64.length / 4) * 3 - padding;
  if (byteLength < 64) return null;

  try {
    // 32 base64 chars decode to 24 bytes — enough for all magic byte checks.
    const head = atob(base64.slice(0, 32));
    if (!hasMagicBytes(mimeType, head)) return null;
  } catch {
    return null;
  }

  return { mimeType, base64, byteLength };
}
