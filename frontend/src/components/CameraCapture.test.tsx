import { DEFAULT_PUBLIC_CONFIG } from "@look-understand/shared";
import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { captureVideoFrame } from "../lib/image/compress";
import { CameraCapture } from "./CameraCapture";

vi.mock("../lib/image/compress", async (importOriginal) => {
  const actual = await importOriginal<typeof import("../lib/image/compress")>();
  return { ...actual, captureVideoFrame: vi.fn() };
});

const captureMock = vi.mocked(captureVideoFrame);
const originalMediaDevices = Object.getOwnPropertyDescriptor(navigator, "mediaDevices");
const originalPlay = HTMLMediaElement.prototype.play;

function makeStream() {
  const stop = vi.fn();
  const track = { stop, kind: "video" } as unknown as MediaStreamTrack;
  const stream = { getTracks: () => [track] } as unknown as MediaStream;
  return { stream, stop };
}

function installMediaDevices(getUserMedia: unknown): void {
  Object.defineProperty(navigator, "mediaDevices", {
    configurable: true,
    value: { getUserMedia },
  });
}

function setVideoSize(video: HTMLVideoElement, width: number, height: number): void {
  Object.defineProperty(video, "videoWidth", { configurable: true, value: width });
  Object.defineProperty(video, "videoHeight", { configurable: true, value: height });
}

const POLICY = DEFAULT_PUBLIC_CONFIG.image;

function renderCamera() {
  const onCapture = vi.fn<(blob: Blob) => void>();
  const onClose = vi.fn<() => void>();
  const onFallbackToUpload = vi.fn<() => void>();
  render(
    <CameraCapture
      policy={POLICY}
      onCapture={onCapture}
      onClose={onClose}
      onFallbackToUpload={onFallbackToUpload}
    />,
  );
  return { onCapture, onClose, onFallbackToUpload };
}

beforeEach(() => {
  captureMock.mockReset();
  captureMock.mockResolvedValue(new Blob(["frame"], { type: "image/jpeg" }));
  HTMLMediaElement.prototype.play = vi.fn(async () => undefined);
});

afterEach(() => {
  if (originalMediaDevices) Object.defineProperty(navigator, "mediaDevices", originalMediaDevices);
  else Reflect.deleteProperty(navigator, "mediaDevices");
  HTMLMediaElement.prototype.play = originalPlay;
});

describe("CameraCapture", () => {
  it("opens the rear camera and captures a JPEG frame", async () => {
    const user = userEvent.setup();
    const getUserMedia = vi.fn(async () => makeStream().stream);
    installMediaDevices(getUserMedia);
    const { onCapture } = renderCamera();

    expect(screen.getByRole("dialog", { name: "拍照" })).toBeInTheDocument();
    expect(screen.getByText("正在打开相机…")).toBeInTheDocument();

    await waitFor(() => expect(screen.getByRole("button", { name: "拍照" })).toBeEnabled());
    expect(getUserMedia).toHaveBeenCalledWith({
      audio: false,
      video: {
        facingMode: { ideal: "environment" },
        width: { ideal: 1920 },
        height: { ideal: 1080 },
      },
    });

    const video = document.querySelector("video");
    expect(video).not.toBeNull();
    const stream = await getUserMedia.mock.results[0]?.value;
    expect(video?.srcObject).toBe(stream);

    await user.click(screen.getByRole("button", { name: "拍照" }));
    // Camera frames are not ready yet in jsdom (videoWidth === 0).
    expect(screen.getByRole("alert")).toHaveTextContent("相机画面尚未准备好，请稍候再试。");
    expect(captureMock).not.toHaveBeenCalled();

    setVideoSize(video as HTMLVideoElement, 1920, 1080);
    await user.click(screen.getByRole("button", { name: "拍照" }));

    await waitFor(() => expect(onCapture).toHaveBeenCalledTimes(1));
    const captured = onCapture.mock.calls[0]?.[0];
    expect(captured?.type).toBe("image/jpeg");
    expect(captureMock).toHaveBeenCalledWith(video, {
      maxDimension: POLICY.highDetailMaxDimension,
      quality: POLICY.cameraJpegQuality,
    });
    expect(screen.queryByRole("alert")).not.toBeInTheDocument();
  });

  it("stops the first stream when switching cameras and stops tracks on unmount", async () => {
    const user = userEvent.setup();
    const first = makeStream();
    const second = makeStream();
    const getUserMedia = vi
      .fn()
      .mockResolvedValueOnce(first.stream)
      .mockResolvedValueOnce(second.stream);
    installMediaDevices(getUserMedia);
    const { unmount } = render(
      <CameraCapture
        policy={POLICY}
        onCapture={vi.fn()}
        onClose={vi.fn()}
        onFallbackToUpload={vi.fn()}
      />,
    );

    await waitFor(() => expect(screen.getByRole("button", { name: "拍照" })).toBeEnabled());
    await user.click(screen.getByRole("button", { name: "切换摄像头" }));

    await waitFor(() => expect(getUserMedia).toHaveBeenCalledTimes(2));
    expect(first.stop).toHaveBeenCalledTimes(1);
    expect(getUserMedia.mock.calls[1]?.[0]).toMatchObject({
      video: { facingMode: { ideal: "user" } },
    });
    expect(second.stop).not.toHaveBeenCalled();

    unmount();
    expect(second.stop).toHaveBeenCalledTimes(1);
  });

  it("reports capture failures and lets the user retry", async () => {
    const user = userEvent.setup();
    installMediaDevices(vi.fn(async () => makeStream().stream));
    captureMock.mockRejectedValueOnce(new Error("canvas failed"));
    const { onCapture } = renderCamera();

    await waitFor(() => expect(screen.getByRole("button", { name: "拍照" })).toBeEnabled());
    const video = document.querySelector("video") as HTMLVideoElement;
    setVideoSize(video, 1280, 960);
    await user.click(screen.getByRole("button", { name: "拍照" }));

    expect(await screen.findByRole("alert")).toHaveTextContent("拍照失败，请重试，或改用“上传照片”。");
    expect(onCapture).not.toHaveBeenCalled();
    expect(screen.getByRole("button", { name: "拍照" })).toBeEnabled();
  });

  it("shows a friendly message when camera permission is denied and offers callbacks", async () => {
    const user = userEvent.setup();
    const denied = Object.assign(new Error("denied"), { name: "NotAllowedError" });
    installMediaDevices(vi.fn(async () => Promise.reject(denied)));
    const { onClose, onFallbackToUpload, onCapture } = renderCamera();

    expect(await screen.findByText(/相机权限被拒绝/)).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "拍照" })).not.toBeInTheDocument();

    await user.click(screen.getByRole("button", { name: "改用上传照片" }));
    expect(onFallbackToUpload).toHaveBeenCalledTimes(1);
    expect(onCapture).not.toHaveBeenCalled();

    await user.click(screen.getByRole("button", { name: "返回" }));
    expect(onClose).toHaveBeenCalledTimes(1);
  });

  it("explains when no camera device exists", async () => {
    const missing = Object.assign(new Error("missing"), { name: "NotFoundError" });
    installMediaDevices(vi.fn(async () => Promise.reject(missing)));
    renderCamera();
    expect(await screen.findByText(/没有找到可用的相机/)).toBeInTheDocument();
  });

  it("explains when the browser has no getUserMedia support", async () => {
    Reflect.deleteProperty(navigator, "mediaDevices");
    renderCamera();
    expect(await screen.findByText(/当前浏览器无法使用相机/)).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "改用上传照片" })).toBeInTheDocument();
  });
});
