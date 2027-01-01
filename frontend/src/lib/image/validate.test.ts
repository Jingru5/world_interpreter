import { describe, expect, it } from "vitest";
import { validateImageFile } from "./validate";

const MB = 1024 * 1024;

function file(type: string, size: number, name = "photo.jpg"): Pick<File, "type" | "size" | "name"> {
  return { type, size, name };
}

describe("validateImageFile", () => {
  it("accepts common image formats within the size limit", () => {
    expect(validateImageFile(file("image/jpeg", 1 * MB), 20 * MB)).toEqual({ ok: true });
    expect(validateImageFile(file("image/png", 5 * MB, "scan.png"), 20 * MB)).toEqual({ ok: true });
    expect(validateImageFile(file("image/webp", 100), 20 * MB)).toEqual({ ok: true });
    expect(validateImageFile(file("IMAGE/JPEG", 100), 20 * MB)).toEqual({ ok: true });
    expect(validateImageFile(file("image/heic", 100, "IMG_0001.HEIC"), 20 * MB)).toEqual({ ok: true });
    expect(validateImageFile(file("", 100, "photo.JPG"), 20 * MB)).toEqual({ ok: true });
  });

  it("accepts a file whose size equals the limit exactly", () => {
    expect(validateImageFile(file("image/jpeg", 20 * MB), 20 * MB)).toEqual({ ok: true });
  });

  it("rejects non-image files", () => {
    const result = validateImageFile(file("application/pdf", 1000, "doc.pdf"), 20 * MB);
    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.message).toContain("JPG");
    expect(validateImageFile(file("", 1000, "notes.txt"), 20 * MB).ok).toBe(false);
  });

  it("rejects empty files", () => {
    const result = validateImageFile(file("image/jpeg", 0), 20 * MB);
    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.message).toContain("空");
  });

  it("rejects files above the size limit and reports the limit in MB", () => {
    const result = validateImageFile(file("image/jpeg", 20 * MB + 1), 20 * MB);
    expect(result.ok).toBe(false);
    if (!result.ok) {
      expect(result.message).toContain("过大");
      expect(result.message).toContain("20 MB");
    }
  });

  it("returns English messages when requested", () => {
    const wrongType = validateImageFile(file("application/pdf", 1000, "doc.pdf"), 20 * MB, "en");
    expect(wrongType).toEqual({ ok: false, message: "Please choose a JPG, PNG, or WebP image." });
    const empty = validateImageFile(file("image/jpeg", 0), 20 * MB, "en");
    expect(empty).toEqual({ ok: false, message: "The image file is empty. Please choose another one." });
    const tooBig = validateImageFile(file("image/jpeg", 20 * MB + 1), 20 * MB, "en");
    expect(tooBig).toEqual({
      ok: false,
      message: "This image is too large (over 20 MB). Please choose a smaller image.",
    });
  });
});
