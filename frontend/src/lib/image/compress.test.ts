import { DEFAULT_PUBLIC_CONFIG } from "@look-understand/shared";
import { afterEach, describe, expect, it, vi } from "vitest";
import { compressImage, computeTargetSize, createThumbnail, type Size } from "./compress";

const IMAGE_POLICY = DEFAULT_PUBLIC_CONFIG.image;

describe("computeTargetSize", () => {
  it("never upscales images that already fit", () => {
    expect(computeTargetSize(800, 600, 1280)).toEqual({ width: 800, height: 600 });
    expect(computeTargetSize(1280, 720, 1280)).toEqual({ width: 1280, height: 720 });
  });

  it("scales the longest side down to the limit and keeps the aspect ratio", () => {
    expect(computeTargetSize(4000, 3000, 1280)).toEqual({ width: 1280, height: 960 });
    expect(computeTargetSize(3000, 4000, 1280)).toEqual({ width: 960, height: 1280 });
    expect(computeTargetSize(4000, 3000, 2048)).toEqual({ width: 2048, height: 1536 });
    expect(computeTargetSize(3000, 2000, 2048)).toEqual({ width: 2048, height: 1365 });
  });

  it("rounds dimensions and keeps at least 1px", () => {
    expect(computeTargetSize(1000, 3, 100)).toEqual({ width: 100, height: 1 });
    expect(computeTargetSize(5000, 3333, 1280)).toEqual({ width: 1280, height: 853 });
  });

  it("throws for invalid dimensions", () => {
    expect(() => computeTargetSize(0, 100, 1280)).toThrow();
    expect(() => computeTargetSize(100, -5, 1280)).toThrow();
    expect(() => computeTargetSize(Number.NaN, 100, 1280)).toThrow();
  });
});

interface FakeCanvasEnv {
  restore: () => void;
  encodes: Array<{ width: number; height: number; type: string; quality: number | undefined }>;
  draws: Size[];
  close: ReturnType<typeof vi.fn>;
}

/**
 * Installs minimal canvas + createImageBitmap fakes in jsdom so the compression loop
 * (quality downgrade, dimension shrink, thumbnail) can be tested without a real canvas.
 */
function installFakeCanvas(
  source: { width: number; height: number },
  encodedSize: (call: { index: number; width: number; height: number; quality: number | undefined }) => number,
): FakeCanvasEnv {
  const originalCreateImageBitmap = (globalThis as { createImageBitmap?: unknown }).createImageBitmap;
  const originalGetContext = HTMLCanvasElement.prototype.getContext;
  const originalToBlob = HTMLCanvasElement.prototype.toBlob;

  const encodes: FakeCanvasEnv["encodes"] = [];
  const draws: Size[] = [];
  const close = vi.fn();

  (globalThis as { createImageBitmap?: unknown }).createImageBitmap = vi.fn(async () => ({
    width: source.width,
    height: source.height,
    close,
  }));

  const fakeContext = {
    fillStyle: "",
    imageSmoothingEnabled: true,
    imageSmoothingQuality: "low",
    fillRect: () => undefined,
    drawImage: (_source: unknown, _x: number, _y: number, width: number, height: number) => {
      draws.push({ width, height });
    },
  };

  HTMLCanvasElement.prototype.getContext = function getContext() {
    return fakeContext;
  } as unknown as typeof HTMLCanvasElement.prototype.getContext;

  HTMLCanvasElement.prototype.toBlob = function toBlob(this: HTMLCanvasElement, callback, type = "image/png", quality) {
    const width = this.width;
    const height = this.height;
    const index = encodes.length;
    encodes.push({ width, height, type, quality });
    const size = encodedSize({ index, width, height, quality });
    // Minimal bytes: FileReader only needs a real Blob to produce a data URL.
    const bytes = new Uint8Array(Math.min(size, 1024));
    const blob = new Blob([bytes], { type });
    Object.defineProperty(blob, "size", { value: size });
    callback(blob);
  } as typeof HTMLCanvasElement.prototype.toBlob;

  return {
    encodes,
    draws,
    close,
    restore: () => {
      (globalThis as { createImageBitmap?: unknown }).createImageBitmap = originalCreateImageBitmap;
      HTMLCanvasElement.prototype.getContext = originalGetContext;
      HTMLCanvasElement.prototype.toBlob = originalToBlob;
    },
  };
}

describe("compressImage", () => {
  let env: FakeCanvasEnv | null = null;

  afterEach(() => {
    env?.restore();
    env = null;
  });

  it("produces a JPEG data URL capped at 1280px in standard mode", async () => {
    env = installFakeCanvas({ width: 4000, height: 3000 }, () => 500_000);
    const result = await compressImage(new Blob(["x"], { type: "image/png" }), {
      policy: IMAGE_POLICY,
      highDetail: false,
    });
    expect(result.dataUrl.startsWith("data:image/jpeg;base64,")).toBe(true);
    expect(result.width).toBe(1280);
    expect(result.height).toBe(960);
    expect(result.byteLength).toBe(500_000);
    expect(env.encodes).toHaveLength(1);
    expect(env.encodes[0]).toMatchObject({ width: 1280, height: 960, type: "image/jpeg", quality: 0.82 });
    expect(env.close).toHaveBeenCalledTimes(1);
  });

  it("uses 2048px and higher quality in high-detail (文字增强) mode", async () => {
    env = installFakeCanvas({ width: 3000, height: 2000 }, () => 900_000);
    const result = await compressImage(new Blob(["x"], { type: "image/png" }), {
      policy: IMAGE_POLICY,
      highDetail: true,
    });
    expect(result.width).toBe(2048);
    expect(result.height).toBe(1365);
    expect(env.encodes[0]).toMatchObject({ width: 2048, height: 1365, quality: 0.9 });
  });

  it("lowers quality step by step until the JPEG fits the byte budget", async () => {
    env = installFakeCanvas({ width: 4000, height: 3000 }, ({ index }) => (index === 0 ? 3_500_000 : 1_200_000));
    const result = await compressImage(new Blob(["x"], { type: "image/png" }), {
      policy: IMAGE_POLICY,
      highDetail: false,
      maxBytes: 3_000_000,
    });
    expect(env.encodes).toHaveLength(2);
    expect(env.encodes[0]?.quality).toBe(0.82);
    expect(env.encodes[1]?.quality).toBe(0.72);
    expect(env.encodes[1]?.width).toBe(1280);
    expect(result.byteLength).toBe(1_200_000);
    expect(result.width).toBe(1280);
  });

  it("shrinks dimensions once quality reaches the lower bound and still terminates", async () => {
    env = installFakeCanvas({ width: 4000, height: 3000 }, () => 4_000_000);
    const result = await compressImage(new Blob(["x"], { type: "image/png" }), {
      policy: IMAGE_POLICY,
      highDetail: false,
      maxBytes: 3_000_000,
    });
    // Six attempts at most; quality bottoms out at 0.5, then dimensions are scaled by 0.8.
    expect(env.encodes.length).toBeLessThanOrEqual(6);
    expect(env.encodes.some((call) => call.width < 1280)).toBe(true);
    expect(Math.min(...env.encodes.map((call) => call.quality ?? 1))).toBeGreaterThanOrEqual(0.5);
    expect(result.byteLength).toBe(4_000_000);
    expect(result.width).toBeLessThan(1280);
    expect(env.close).toHaveBeenCalledTimes(1);
  });

  it("reports which drawn size was used for the returned dimensions", async () => {
    env = installFakeCanvas({ width: 4000, height: 3000 }, ({ index }) => (index < 4 ? 3_500_000 : 2_000_000));
    const result = await compressImage(new Blob(["x"], { type: "image/png" }), {
      policy: IMAGE_POLICY,
      highDetail: false,
      maxBytes: 3_000_000,
    });
    const lastEncode = env.encodes[env.encodes.length - 1];
    expect(result.width).toBe(lastEncode?.width);
    expect(result.height).toBe(lastEncode?.height);
  });
});

describe("createThumbnail", () => {
  it("creates a small JPEG thumbnail without upscaling", async () => {
    const env = installFakeCanvas({ width: 1280, height: 960 }, () => 40_000);
    try {
      const thumb = await createThumbnail(new Blob(["x"], { type: "image/jpeg" }));
      expect(thumb.width).toBe(320);
      expect(thumb.height).toBe(240);
      expect(thumb.dataUrl.startsWith("data:image/jpeg;base64,")).toBe(true);
      expect(env.encodes[0]).toMatchObject({ width: 320, height: 240, quality: 0.72 });
    } finally {
      env.restore();
    }
  });
});
