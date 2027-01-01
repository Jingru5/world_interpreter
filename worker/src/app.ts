import {
  AI_DISCLOSURE,
  API_KEY_HEADER,
  APP_NAME,
  APP_VERSION,
  DEFAULT_LIMITS,
  DEFAULT_TARGET_LANGUAGE,
  IMAGE_POLICY,
  TARGET_LANGUAGES,
  isValidApiKeyFormat,
  normalizeApiKey,
  type AnalysisResult,
  type ApiMeta,
  type FollowupResult,
  type HealthStatus,
  type PublicConfig,
  type UserContext,
  type VerifyKeyResult,
} from "@look-understand/shared";
import { Hono } from "hono";
import { VisionProviderError } from "./ai/errors";
import { GeminiVisionProvider } from "./ai/gemini";
import { redactSecret } from "./ai/geminiHttp";
import { verifyGeminiApiKey } from "./ai/verifyKey";
import type { VisionProvider } from "./ai/VisionProvider";
import { isOriginAllowed, loadConfig, type AppConfig } from "./config";
import type { Env } from "./env";
import { API_ERROR_DEFINITIONS, failureResponse, successResponse } from "./http/responses";
import { analyzeRequestSchema, followupRequestSchema, staffMessageRequestSchema } from "./schemas/request";
import { UsageLimiter, type RateLimits } from "./usage/limiter";
import { parseImageDataUrl } from "./utils/image";
import { consoleLogger, type Logger } from "./utils/logger";

/** Request bodies larger than this are rejected before JSON parsing (up to 4 base64 images + context). */
const MAX_BODY_BYTES = 20 * 1024 * 1024;

interface AppBindings {
  Bindings: Env;
  Variables: {
    requestId: string;
  };
}

export interface AppOptions {
  /** Injectable fetch for tests (defaults to global fetch at call time). */
  fetchImpl?: typeof fetch;
  now?: () => number;
  sleep?: (ms: number) => Promise<void>;
  logger?: Logger;
  /** Override provider construction per request (the second argument is that request's user key). */
  createProvider?: (config: AppConfig, apiKey: string) => VisionProvider;
}

type BodyReadResult = { ok: true; value: unknown } | { ok: false; response: Response };

type ApiKeyReadResult =
  | { ok: true; apiKey: string }
  | { ok: false; code: "API_KEY_REQUIRED" | "API_KEY_INVALID" };

/** Reads the per-request personal key from its header. The value is never logged or stored. */
function readApiKey(request: Request): ApiKeyReadResult {
  const raw = request.headers.get(API_KEY_HEADER);
  const apiKey = raw === null ? "" : normalizeApiKey(raw);
  if (!apiKey) return { ok: false, code: "API_KEY_REQUIRED" };
  if (!isValidApiKeyFormat(apiKey)) return { ok: false, code: "API_KEY_INVALID" };
  return { ok: true, apiKey };
}

function providerErrorOutcome(code: string): "warn" | "error" {
  if (code === "IMAGE_UNCLEAR" || code === "AI_BLOCKED" || code === "API_KEY_INVALID" || code === "QUOTA_EXCEEDED") {
    return "warn";
  }
  return "error";
}

function errorDetail(error: unknown): string {
  return error instanceof Error ? `${error.name}: ${error.message}`.slice(0, 200) : "unknown";
}

async function readJsonBody(request: Request): Promise<BodyReadResult> {
  const declared = request.headers.get("content-length");
  if (declared !== null && Number(declared) > MAX_BODY_BYTES) {
    return { ok: false, response: failureResponse("PAYLOAD_TOO_LARGE") };
  }

  let text: string;
  try {
    text = await request.text();
  } catch {
    return { ok: false, response: failureResponse("INVALID_REQUEST") };
  }

  if (new TextEncoder().encode(text).byteLength > MAX_BODY_BYTES) {
    return { ok: false, response: failureResponse("PAYLOAD_TOO_LARGE") };
  }
  if (!text.trim()) {
    return { ok: false, response: failureResponse("INVALID_REQUEST") };
  }
  try {
    return { ok: true, value: JSON.parse(text) as unknown };
  } catch {
    return { ok: false, response: failureResponse("INVALID_REQUEST") };
  }
}

/** Best-effort client identifier for per-client rate limiting. Never logged or persisted. */
function getClientId(request: Request): string {
  const direct = request.headers.get("cf-connecting-ip");
  if (direct && direct.trim()) return direct.trim().slice(0, 64);
  const forwarded = request.headers.get("x-forwarded-for");
  if (forwarded) {
    const first = forwarded.split(",")[0]?.trim();
    if (first) return first.slice(0, 64);
  }
  return "unknown";
}

export function createApp(options: AppOptions = {}) {
  const logger = options.logger ?? consoleLogger;
  const now = options.now ?? (() => Date.now());
  const limiter = new UsageLimiter(now);
  const app = new Hono<AppBindings>();

  const getProvider = (config: AppConfig, apiKey: string): VisionProvider => {
    if (options.createProvider) return options.createProvider(config, apiKey);
    return new GeminiVisionProvider({
      apiKey,
      model: config.geminiModel,
      fallbackModels: config.geminiFallbackModels,
      thinkingLevel: config.geminiThinkingLevel,
      baseUrl: config.geminiApiBaseUrl,
      timeoutMs: config.requestTimeoutMs,
      fetchImpl: options.fetchImpl,
      sleep: options.sleep,
      onUsage: (usage) => logger.info({ msg: "ai.usage", ...usage }),
    });
  };

  const toLimits = (config: AppConfig): RateLimits => ({
    clientRateLimitPerMinute: config.clientRateLimitPerMinute,
  });

  const safeDetail = (detail: string | undefined, apiKey: string): string | undefined =>
    detail === undefined ? undefined : redactSecret(detail, apiKey);

  // Request id, security headers, and CORS (applied to every response, including raw Response objects).
  app.use("*", async (c, next) => {
    const requestId = crypto.randomUUID().slice(0, 8);
    c.set("requestId", requestId);

    const origin = c.req.header("origin");
    const config = loadConfig(c.env);
    const allowed = Boolean(origin && isOriginAllowed(origin, config.allowedOrigins));
    const corsOrigin = config.allowedOrigins.includes("*") ? "*" : origin;

    if (c.req.method === "OPTIONS") {
      const headers = new Headers({
        "x-request-id": requestId,
        "cache-control": "no-store",
        "x-content-type-options": "nosniff",
      });
      if (allowed && corsOrigin) {
        headers.set("access-control-allow-origin", corsOrigin);
        headers.set("access-control-allow-methods", "GET, POST, OPTIONS");
        headers.set("access-control-allow-headers", `content-type, ${API_KEY_HEADER}`);
        headers.set("access-control-max-age", "86400");
        headers.set("vary", "Origin");
      }
      return new Response(null, { status: 204, headers });
    }

    await next();
    c.res.headers.set("x-request-id", requestId);
    c.res.headers.set("x-content-type-options", "nosniff");
    c.res.headers.set("referrer-policy", "no-referrer");
    if (allowed && corsOrigin) {
      c.res.headers.set("access-control-allow-origin", corsOrigin);
      c.res.headers.append("vary", "Origin");
    }
  });

  app.get("/api/health", () => {
    const status: HealthStatus = {
      status: "ok",
      time: new Date(now()).toISOString(),
    };
    return successResponse(status);
  });

  app.get("/api/config", (c) => {
    const config = loadConfig(c.env);
    const publicConfig: PublicConfig = {
      appName: APP_NAME,
      version: APP_VERSION,
      targetLanguages: TARGET_LANGUAGES,
      defaultTargetLanguage: DEFAULT_TARGET_LANGUAGE,
      maxImageBytes: config.maxImageBytes,
      maxImages: DEFAULT_LIMITS.maxImages,
      maxQuestionLength: DEFAULT_LIMITS.maxQuestionLength,
      image: { ...IMAGE_POLICY, maxUploadBytes: DEFAULT_LIMITS.maxUploadBytes },
      aiDisclosure: AI_DISCLOSURE,
    };
    return successResponse(publicConfig);
  });

  app.post("/api/analyze", async (c) => {
    const started = now();
    const requestId = c.get("requestId");
    const route = "/api/analyze";
    const config = loadConfig(c.env);

    const finish = (outcome: "ok" | "warn" | "error", fields: Record<string, unknown>): void => {
      const event = { msg: "request", route, requestId, outcome, durationMs: now() - started, ...fields };
      if (outcome === "error") logger.error(event);
      else if (outcome === "warn") logger.warn(event);
      else logger.info(event);
    };

    const keyResult = readApiKey(c.req.raw);
    if (!keyResult.ok) {
      finish("warn", { status: API_ERROR_DEFINITIONS[keyResult.code].status, code: keyResult.code });
      return failureResponse(keyResult.code);
    }
    const apiKey = keyResult.apiKey;

    const body = await readJsonBody(c.req.raw);
    if (!body.ok) {
      finish("warn", { status: body.response.status, code: "BODY_REJECTED" });
      return body.response;
    }

    const parsed = analyzeRequestSchema.safeParse(body.value);
    if (!parsed.success) {
      finish("warn", { status: 400, code: "INVALID_REQUEST" });
      return failureResponse("INVALID_REQUEST");
    }

    const parsedImages = [];
    let totalImageBytes = 0;
    for (const rawImage of parsed.data.images) {
      const image = parseImageDataUrl(rawImage);
      if (!image) {
        finish("warn", { status: 400, code: "INVALID_IMAGE" });
        return failureResponse("INVALID_IMAGE");
      }
      if (image.byteLength > config.maxImageBytes) {
        finish("warn", { status: 413, code: "IMAGE_TOO_LARGE", imageBytes: image.byteLength });
        return failureResponse("IMAGE_TOO_LARGE");
      }
      parsedImages.push(image);
      totalImageBytes += image.byteLength;
    }

    const reservation = limiter.reserve(getClientId(c.req.raw), toLimits(config));
    if (!reservation.allowed) {
      finish("warn", {
        status: 429,
        code: reservation.code,
        retryAfterSeconds: reservation.retryAfterSeconds,
      });
      return failureResponse(reservation.code, { retryAfterSeconds: reservation.retryAfterSeconds });
    }

    try {
      const context: UserContext = parsed.data.context;
      const provider = getProvider(config, apiKey);
      const result: AnalysisResult = await provider.analyze({
        images: parsed.data.images,
        context,
        language: context.targetLanguage,
      });
      const meta: ApiMeta = { requestId };
      finish("ok", {
        status: 200,
        scene: result.scene,
        evidenceLevel: result.evidenceLevel,
        sections: result.sections.length,
        imageCount: parsedImages.length,
        imageBytes: totalImageBytes,
      });
      return successResponse(result, meta);
    } catch (error) {
      if (error instanceof VisionProviderError) {
        finish(providerErrorOutcome(error.code), {
          status: API_ERROR_DEFINITIONS[error.code].status,
          code: error.code,
          upstreamStatus: error.upstreamStatus,
          detail: safeDetail(error.upstreamDetail, apiKey),
        });
        return failureResponse(error.code, {
          message: error.message,
          retryAfterSeconds: error.retryAfterSeconds,
        });
      }
      finish("error", {
        status: 500,
        code: "INTERNAL",
        detail: redactSecret(errorDetail(error), apiKey),
      });
      return failureResponse("INTERNAL");
    }
  });

  app.post("/api/followup", async (c) => {
    const started = now();
    const requestId = c.get("requestId");
    const route = "/api/followup";
    const config = loadConfig(c.env);

    const finish = (outcome: "ok" | "warn" | "error", fields: Record<string, unknown>): void => {
      const event = { msg: "request", route, requestId, outcome, durationMs: now() - started, ...fields };
      if (outcome === "error") logger.error(event);
      else if (outcome === "warn") logger.warn(event);
      else logger.info(event);
    };

    const keyResult = readApiKey(c.req.raw);
    if (!keyResult.ok) {
      finish("warn", { status: API_ERROR_DEFINITIONS[keyResult.code].status, code: keyResult.code });
      return failureResponse(keyResult.code);
    }
    const apiKey = keyResult.apiKey;

    const body = await readJsonBody(c.req.raw);
    if (!body.ok) {
      finish("warn", { status: body.response.status, code: "BODY_REJECTED" });
      return body.response;
    }

    const parsed = followupRequestSchema.safeParse(body.value);
    if (!parsed.success) {
      finish("warn", { status: 400, code: "INVALID_REQUEST" });
      return failureResponse("INVALID_REQUEST");
    }

    const parsedImages = [];
    let totalImageBytes = 0;
    for (const rawImage of parsed.data.images) {
      const image = parseImageDataUrl(rawImage);
      if (!image) {
        finish("warn", { status: 400, code: "INVALID_IMAGE" });
        return failureResponse("INVALID_IMAGE");
      }
      if (image.byteLength > config.maxImageBytes) {
        finish("warn", { status: 413, code: "IMAGE_TOO_LARGE", imageBytes: image.byteLength });
        return failureResponse("IMAGE_TOO_LARGE");
      }
      parsedImages.push(image);
      totalImageBytes += image.byteLength;
    }

    const reservation = limiter.reserve(getClientId(c.req.raw), toLimits(config));
    if (!reservation.allowed) {
      finish("warn", {
        status: 429,
        code: reservation.code,
        retryAfterSeconds: reservation.retryAfterSeconds,
      });
      return failureResponse(reservation.code, { retryAfterSeconds: reservation.retryAfterSeconds });
    }

    try {
      const context: UserContext = parsed.data.context;
      const previousResult: AnalysisResult = parsed.data.previousResult;
      const provider = getProvider(config, apiKey);
      const result: FollowupResult = await provider.followup({
        images: parsed.data.images,
        previousResult,
        question: parsed.data.question,
        context,
      });
      const meta: ApiMeta = { requestId };
      finish("ok", {
        status: 200,
        scene: previousResult.scene,
        questionChars: parsed.data.question.length,
        imageCount: parsedImages.length,
        imageBytes: totalImageBytes,
      });
      return successResponse(result, meta);
    } catch (error) {
      if (error instanceof VisionProviderError) {
        finish(providerErrorOutcome(error.code), {
          status: API_ERROR_DEFINITIONS[error.code].status,
          code: error.code,
          upstreamStatus: error.upstreamStatus,
          detail: safeDetail(error.upstreamDetail, apiKey),
        });
        return failureResponse(error.code, {
          message: error.message,
          retryAfterSeconds: error.retryAfterSeconds,
        });
      }
      finish("error", {
        status: 500,
        code: "INTERNAL",
        detail: redactSecret(errorDetail(error), apiKey),
      });
      return failureResponse("INTERNAL");
    }
  });

  app.post("/api/staff-message", async (c) => {
    const started = now();
    const requestId = c.get("requestId");
    const route = "/api/staff-message";
    const config = loadConfig(c.env);

    const finish = (outcome: "ok" | "warn" | "error", fields: Record<string, unknown>): void => {
      const event = { msg: "request", route, requestId, outcome, durationMs: now() - started, ...fields };
      if (outcome === "error") logger.error(event);
      else if (outcome === "warn") logger.warn(event);
      else logger.info(event);
    };

    const keyResult = readApiKey(c.req.raw);
    if (!keyResult.ok) {
      finish("warn", { status: API_ERROR_DEFINITIONS[keyResult.code].status, code: keyResult.code });
      return failureResponse(keyResult.code);
    }
    const apiKey = keyResult.apiKey;

    const body = await readJsonBody(c.req.raw);
    if (!body.ok) {
      finish("warn", { status: body.response.status, code: "BODY_REJECTED" });
      return body.response;
    }

    const parsed = staffMessageRequestSchema.safeParse(body.value);
    if (!parsed.success) {
      finish("warn", { status: 400, code: "INVALID_REQUEST" });
      return failureResponse("INVALID_REQUEST");
    }

    const reservation = limiter.reserve(getClientId(c.req.raw), toLimits(config));
    if (!reservation.allowed) {
      finish("warn", {
        status: 429,
        code: reservation.code,
        retryAfterSeconds: reservation.retryAfterSeconds,
      });
      return failureResponse(reservation.code, { retryAfterSeconds: reservation.retryAfterSeconds });
    }

    try {
      const provider = getProvider(config, apiKey);
      const result = await provider.staffMessage({
        previousResult: parsed.data.previousResult,
        message: parsed.data.message,
        context: parsed.data.context,
      });
      const meta: ApiMeta = { requestId };
      finish("ok", {
        status: 200,
        scene: parsed.data.previousResult.scene,
        messageChars: parsed.data.message.length,
      });
      return successResponse(result, meta);
    } catch (error) {
      if (error instanceof VisionProviderError) {
        finish(providerErrorOutcome(error.code), {
          status: API_ERROR_DEFINITIONS[error.code].status,
          code: error.code,
          upstreamStatus: error.upstreamStatus,
          detail: safeDetail(error.upstreamDetail, apiKey),
        });
        return failureResponse(error.code, {
          message: error.message,
          retryAfterSeconds: error.retryAfterSeconds,
        });
      }
      finish("error", {
        status: 500,
        code: "INTERNAL",
        detail: redactSecret(errorDetail(error), apiKey),
      });
      return failureResponse("INTERNAL");
    }
  });

  app.get("/api/verify-key", async (c) => {
    const started = now();
    const requestId = c.get("requestId");
    const route = "/api/verify-key";
    const config = loadConfig(c.env);

    const finish = (outcome: "ok" | "warn" | "error", fields: Record<string, unknown>): void => {
      const event = { msg: "request", route, requestId, outcome, durationMs: now() - started, ...fields };
      if (outcome === "error") logger.error(event);
      else if (outcome === "warn") logger.warn(event);
      else logger.info(event);
    };

    const keyResult = readApiKey(c.req.raw);
    if (!keyResult.ok) {
      finish("warn", { status: API_ERROR_DEFINITIONS[keyResult.code].status, code: keyResult.code });
      return failureResponse(keyResult.code);
    }
    const apiKey = keyResult.apiKey;

    const reservation = limiter.reserve(getClientId(c.req.raw), toLimits(config));
    if (!reservation.allowed) {
      finish("warn", {
        status: 429,
        code: reservation.code,
        retryAfterSeconds: reservation.retryAfterSeconds,
      });
      return failureResponse(reservation.code, { retryAfterSeconds: reservation.retryAfterSeconds });
    }

    try {
      await verifyGeminiApiKey({
        apiKey,
        model: config.geminiModel,
        baseUrl: config.geminiApiBaseUrl,
        timeoutMs: config.requestTimeoutMs,
        fetchImpl: options.fetchImpl,
      });
      const result: VerifyKeyResult = { valid: true };
      finish("ok", { status: 200 });
      return successResponse(result);
    } catch (error) {
      if (error instanceof VisionProviderError) {
        finish(providerErrorOutcome(error.code), {
          status: API_ERROR_DEFINITIONS[error.code].status,
          code: error.code,
          upstreamStatus: error.upstreamStatus,
          detail: safeDetail(error.upstreamDetail, apiKey),
        });
        return failureResponse(error.code, {
          message: error.message,
          retryAfterSeconds: error.retryAfterSeconds,
        });
      }
      finish("error", {
        status: 500,
        code: "INTERNAL",
        detail: redactSecret(errorDetail(error), apiKey),
      });
      return failureResponse("INTERNAL");
    }
  });

  app.notFound(() => failureResponse("NOT_FOUND"));

  app.onError((error, c) => {
    logger.error({
      msg: "unhandled_error",
      requestId: c.get("requestId") || "unknown",
      detail: error instanceof Error ? `${error.name}: ${error.message}`.slice(0, 300) : "unknown",
    });
    return failureResponse("INTERNAL");
  });

  return app;
}
