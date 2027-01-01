import { describe, expect, it } from "vitest";
import { parseImageDataUrl } from "../src/utils/image";
import {
  VALID_JPEG_BASE64,
  VALID_JPEG_DATA_URL,
  VALID_PNG_DATA_URL,
  VALID_WEBP_BASE64,
} from "./helpers";

describe("parseImageDataUrl", () => {
  it("parses valid JPEG, PNG, and WebP data URLs", () => {
    const jpeg = parseImageDataUrl(VALID_JPEG_DATA_URL);
    expect(jpeg).not.toBeNull();
    expect(jpeg?.mimeType).toBe("image/jpeg");
    expect(jpeg?.base64).toBe(VALID_JPEG_BASE64);
    expect(jpeg?.byteLength).toBeGreaterThanOrEqual(256);

    expect(parseImageDataUrl(VALID_PNG_DATA_URL)?.mimeType).toBe("image/png");
    expect(parseImageDataUrl(`data:image/webp;base64,${VALID_WEBP_BASE64}`)?.mimeType).toBe("image/webp");
  });

  it("rejects unsupported media types", () => {
    expect(parseImageDataUrl(`data:image/svg+xml;base64,${VALID_JPEG_BASE64}`)).toBeNull();
    expect(parseImageDataUrl(`data:image/gif;base64,${VALID_JPEG_BASE64}`)).toBeNull();
    expect(parseImageDataUrl(`data:text/plain;base64,${VALID_JPEG_BASE64}`)).toBeNull();
    expect(parseImageDataUrl(`data:image/heic;base64,${VALID_JPEG_BASE64}`)).toBeNull();
  });

  it("rejects mismatched magic bytes (declared type must match content)", () => {
    expect(parseImageDataUrl(`data:image/png;base64,${VALID_JPEG_BASE64}`)).toBeNull();
    expect(parseImageDataUrl(`data:image/jpeg;base64,${VALID_WEBP_BASE64}`)).toBeNull();
  });

  it("rejects malformed input", () => {
    expect(parseImageDataUrl(null)).toBeNull();
    expect(parseImageDataUrl(42)).toBeNull();
    expect(parseImageDataUrl("")).toBeNull();
    expect(parseImageDataUrl("not a data url")).toBeNull();
    expect(parseImageDataUrl(`${VALID_JPEG_DATA_URL}extra`)).toBeNull();
    expect(parseImageDataUrl(VALID_JPEG_DATA_URL.replace("base64,", ""))).toBeNull();
    // Invalid base64 characters
    expect(parseImageDataUrl(VALID_JPEG_DATA_URL.slice(0, 40) + "!!!!" + VALID_JPEG_DATA_URL.slice(44))).toBeNull();
  });

  it("rejects images that are too small to be real", () => {
    const tiny = `data:image/jpeg;base64,${btoa("\xff\xd8\xff\xe0")}`;
    expect(parseImageDataUrl(tiny)).toBeNull();
  });

  it("rejects base64 with bad padding/length", () => {
    expect(parseImageDataUrl(`${VALID_JPEG_DATA_URL}A`)).toBeNull();
  });
});
