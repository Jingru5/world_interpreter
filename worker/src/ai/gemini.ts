import type { AnalysisResult, FollowupResult, StaffMessageResult } from "@look-understand/shared";
import { DEFAULT_REQUEST_TIMEOUT_MS, DEFAULT_GEMINI_BASE_URL } from "../config";
import { buildAnalyzePrompt } from "../prompts/analyze";
import { buildFollowupPrompt } from "../prompts/followup";
import { buildStaffMessagePrompt } from "../prompts/staffMessage";
import {
  ANALYZE_SYSTEM_PROMPT,
  FOLLOWUP_SYSTEM_PROMPT,
  STAFF_MESSAGE_SYSTEM_PROMPT,
} from "../prompts/system";
import {
  aiAnalysisSchema,
  aiFollowupResultSchema,
  aiStaffMessageSchema,
  toAnalysisResult,
  toFollowupResult,
  toStaffMessageResult,
} from "../schemas/analysis";
import { parseImageDataUrl } from "../utils/image";
import { VisionProviderError } from "./errors";
import {
  GEMINI_MESSAGES,
  quotaErrorMessage,
  readGeminiErrorInfo,
  redactSecret,
  type GeminiErrorInfo,
} from "./geminiHttp";
import {
  geminiAnalysisResponseSchema,
  geminiFollowupResponseSchema,
  geminiStaffMessageResponseSchema,
} from "./responseSchemas";
import type { AnalyzeInput, FollowupInput, StaffMessageInput, VisionProvider } from "./VisionProvider";

export interface GeminiUsage {
  kind: "analyze" | "followup" | "staff";
  model: string;
  promptTokens: number;
  candidateTokens: number;
  totalTokens: number;
  durationMs: number;
}

/** Default share of the total timeout budget the primary model may use for an analysis. */
export const DEFAULT_ANALYZE_PRIMARY_TIMEOUT_MS = 65_000;
/**
 * Default share of the total timeout budget the primary model may use for a follow-up.
 * Follow-ups are concise, so a slow primary gets cut off early and the backup chain can answer.
 */
export const DEFAULT_FOLLOWUP_PRIMARY_TIMEOUT_MS = 40_000;
/** Default per-model timeout for each fallback model attempt (capped by the total budget). */
export const DEFAULT_FALLBACK_ATTEMPT_TIMEOUT_MS = 25_000;

export interface GeminiVisionProviderOptions {
  apiKey: string;
  model: string;
  /**
   * Ordered fallback models tried once each, in order, when the primary model is unavailable
   * (HTTP 404/408/429/5xx, a network failure, or a timeout that leaves enough budget).
   * Entries equal to `model` or duplicated are ignored.
   */
  fallbackModels?: string[];
  /** "minimal" | "low" | "medium" | "high"; empty/undefined omits thinkingConfig. */
  thinkingLevel?: string;
  baseUrl?: string;
  /** Total timeout budget shared by all attempts and fallback models. */
  timeoutMs?: number;
  /** Max time for the primary model on analyze; defaults to 65s (capped at timeoutMs). */
  analyzePrimaryTimeoutMs?: number;
  /** Max time for the primary model on follow-up; defaults to 40s (capped at timeoutMs). */
  followupPrimaryTimeoutMs?: number;
  /** Max time for each fallback model attempt; defaults to 25s (capped at timeoutMs). */
  fallbackTimeoutMs?: number;
  maxAttempts?: number;
  retryDelayMs?: number;
  fetchImpl?: typeof fetch;
  sleep?: (ms: number) => Promise<void>;
  onUsage?: (usage: GeminiUsage) => void;
  now?: () => number;
}

interface GeminiPart {
  text?: string;
  thought?: boolean;
}

interface GeminiCandidate {
  content?: { parts?: GeminiPart[] };
  finishReason?: string;
}

interface GeminiResponse {
  candidates?: GeminiCandidate[];
  promptFeedback?: { blockReason?: string };
  usageMetadata?: {
    promptTokenCount?: number;
    candidatesTokenCount?: number;
    totalTokenCount?: number;
  };
  error?: { code?: number; message?: string; status?: string };
}

interface GenerateRequest {
  kind: "analyze" | "followup" | "staff";
  imageDataUrls: string[];
  systemInstruction: string;
  prompt: string;
  responseSchema: unknown;
}

interface ParsedImageInput {
  mimeType: string;
  base64: string;
}

const BLOCKED_FINISH_REASONS = new Set([
  "SAFETY",
  "RECITATION",
  "BLOCKLIST",
  "PROHIBITED_CONTENT",
  "SPII",
  "IMAGE_SAFETY",
]);

/** Do not start a retry once the remaining request budget is this small. */
const MIN_RETRY_BUDGET_MS = 1_000;

const MESSAGES = {
  invalidKey: GEMINI_MESSAGES.invalidKey,
  unavailable: GEMINI_MESSAGES.unavailable,
  busy: GEMINI_MESSAGES.busy,
  badImage: "AI 服务暂时无法处理这张图片，请换一张照片或稍后再试。",
  timeout: GEMINI_MESSAGES.timeout,
  blocked: "AI 无法分析这张图片，请更换一张图片重试。",
  invalid: "AI 返回的结果不完整，请重试。",
  unclear:
    "这张图片不够清晰，无法可靠识别。请保持手机稳定、靠近拍摄对象，并在光线充足的环境下重试。",
} as const;

function defaultSleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

/**
 * Network failures, 404/408/429/5xx responses may mean the primary model is overloaded,
 * retired, or rate-limited for this key/project while the backup model still has capacity or
 * a separate quota, so trying it once can succeed. Bad keys, blocked content, other 4xx
 * responses and malformed outputs are not model-availability issues. Timeouts are handled
 * separately: a slow model may fall back only when enough of the total budget remains.
 */
function isModelAvailabilityError(error: VisionProviderError): boolean {
  if (error.code === "QUOTA_EXCEEDED") return error.upstreamStatus === 429;
  if (error.code !== "AI_UNAVAILABLE") return false;
  const status = error.upstreamStatus;
  if (status !== undefined) return status === 404 || status === 408 || status >= 500;
  return error.cause !== undefined;
}

function canFallBackAfter(error: VisionProviderError): boolean {
  return error.code === "AI_TIMEOUT" || isModelAvailabilityError(error);
}

function describeError(error: unknown): string {
  if (error instanceof Error) return `${error.name}: ${error.message}`.slice(0, 300);
  return String(error).slice(0, 300);
}

function parseJsonLoose(text: string): unknown {
  const trimmed = text.trim();
  const candidates: string[] = [trimmed];
  const fence = /^```(?:json)?\s*([\s\S]*?)\s*```$/i.exec(trimmed);
  if (fence?.[1]) candidates.push(fence[1].trim());
  const firstBrace = trimmed.indexOf("{");
  const lastBrace = trimmed.lastIndexOf("}");
  if (firstBrace > 0 && lastBrace > firstBrace) {
    candidates.push(trimmed.slice(firstBrace, lastBrace + 1));
  }
  for (const candidate of candidates) {
    try {
      return JSON.parse(candidate) as unknown;
    } catch {
      // try next candidate
    }
  }
  return undefined;
}

function summarizeIssues(error: { issues: Array<{ path: PropertyKey[]; message: string }> }): string {
  return error.issues
    .slice(0, 5)
    .map((issue) => `${issue.path.map(String).join(".") || "(root)"}: ${issue.message}`)
    .join("; ")
    .slice(0, 500);
}

/**
 * Google Gemini implementation of VisionProvider (Gemini Developer API, `generateContent`).
 * Uses structured output (`responseMimeType: application/json` + `responseSchema`) and validates
 * every response with Zod before exposing it to callers.
 */
export class GeminiVisionProvider implements VisionProvider {
  private readonly apiKey: string;
  private readonly model: string;
  private readonly fallbackModels: string[];
  private readonly thinkingLevel: string;
  private readonly baseUrl: string;
  private readonly timeoutMs: number;
  private readonly analyzePrimaryTimeoutMs: number;
  private readonly followupPrimaryTimeoutMs: number;
  private readonly fallbackTimeoutMs: number;
  /** Do not start another model unless at least this much of the total budget remains. */
  private readonly minFallbackBudgetMs: number;
  private readonly maxAttempts: number;
  private readonly retryDelayMs: number;
  private readonly fetchImpl: typeof fetch;
  private readonly sleep: (ms: number) => Promise<void>;
  private readonly onUsage?: (usage: GeminiUsage) => void;
  private readonly now: () => number;

  constructor(options: GeminiVisionProviderOptions) {
    this.apiKey = options.apiKey;
    this.model = options.model;
    const seenModels = new Set([this.model]);
    const fallbackModels: string[] = [];
    for (const candidate of options.fallbackModels ?? []) {
      const model = candidate.trim();
      if (!model || seenModels.has(model)) continue;
      seenModels.add(model);
      fallbackModels.push(model);
    }
    this.fallbackModels = fallbackModels;
    this.thinkingLevel = options.thinkingLevel?.trim() ?? "";
    this.baseUrl = (options.baseUrl ?? DEFAULT_GEMINI_BASE_URL).replace(/\/+$/, "");
    this.timeoutMs = options.timeoutMs ?? DEFAULT_REQUEST_TIMEOUT_MS;
    this.analyzePrimaryTimeoutMs = Math.min(
      this.timeoutMs,
      Math.max(1, options.analyzePrimaryTimeoutMs ?? DEFAULT_ANALYZE_PRIMARY_TIMEOUT_MS),
    );
    this.followupPrimaryTimeoutMs = Math.min(
      this.timeoutMs,
      Math.max(1, options.followupPrimaryTimeoutMs ?? DEFAULT_FOLLOWUP_PRIMARY_TIMEOUT_MS),
    );
    this.fallbackTimeoutMs = Math.min(
      this.timeoutMs,
      Math.max(1, options.fallbackTimeoutMs ?? DEFAULT_FALLBACK_ATTEMPT_TIMEOUT_MS),
    );
    this.minFallbackBudgetMs = Math.min(1_000, Math.max(1, Math.floor(this.timeoutMs / 2)));
    this.maxAttempts = Math.max(1, options.maxAttempts ?? 2);
    this.retryDelayMs = Math.max(0, options.retryDelayMs ?? 400);
    this.fetchImpl = options.fetchImpl ?? ((input, init) => globalThis.fetch(input, init));
    this.sleep = options.sleep ?? defaultSleep;
    this.onUsage = options.onUsage;
    this.now = options.now ?? Date.now;
  }

  async analyze(input: AnalyzeInput): Promise<AnalysisResult> {
    const { raw } = await this.generateJson(
      {
        kind: "analyze",
        imageDataUrls: input.images,
        systemInstruction: ANALYZE_SYSTEM_PROMPT,
        prompt: buildAnalyzePrompt(input.context),
        responseSchema: geminiAnalysisResponseSchema,
      },
      this.analyzePrimaryTimeoutMs,
    );

    const parsed = aiAnalysisSchema.safeParse(raw);
    if (!parsed.success) {
      throw new VisionProviderError("AI_INVALID_RESPONSE", MESSAGES.invalid, {
        upstreamDetail: `Analysis schema mismatch: ${summarizeIssues(parsed.error)}`,
      });
    }
    if (parsed.data.unableToIdentify) {
      throw new VisionProviderError("IMAGE_UNCLEAR", MESSAGES.unclear);
    }
    return toAnalysisResult(parsed.data, input.language);
  }

  async followup(input: FollowupInput): Promise<FollowupResult> {
    const { raw } = await this.generateJson(
      {
        kind: "followup",
        imageDataUrls: input.images,
        systemInstruction: FOLLOWUP_SYSTEM_PROMPT,
        prompt: buildFollowupPrompt({
          context: input.context,
          previousResult: input.previousResult,
          question: input.question,
        }),
        responseSchema: geminiFollowupResponseSchema,
      },
      this.followupPrimaryTimeoutMs,
    );

    const parsed = aiFollowupResultSchema.safeParse(raw);
    if (!parsed.success) {
      throw new VisionProviderError("AI_INVALID_RESPONSE", MESSAGES.invalid, {
        upstreamDetail: `Follow-up schema mismatch: ${summarizeIssues(parsed.error)}`,
      });
    }
    return toFollowupResult(parsed.data, input.context.targetLanguage);
  }

  async staffMessage(input: StaffMessageInput): Promise<StaffMessageResult> {
    const { raw } = await this.generateJson(
      {
        kind: "staff",
        imageDataUrls: [],
        systemInstruction: STAFF_MESSAGE_SYSTEM_PROMPT,
        prompt: buildStaffMessagePrompt({
          context: input.context,
          previousResult: input.previousResult,
          message: input.message,
        }),
        responseSchema: geminiStaffMessageResponseSchema,
      },
      this.followupPrimaryTimeoutMs,
    );

    const parsed = aiStaffMessageSchema.safeParse(raw);
    if (!parsed.success) {
      throw new VisionProviderError("AI_INVALID_RESPONSE", MESSAGES.invalid, {
        upstreamDetail: `Staff message schema mismatch: ${summarizeIssues(parsed.error)}`,
      });
    }
    return toStaffMessageResult(parsed.data);
  }

  /** Visible for tests: builds the JSON request body sent to Gemini. */
  buildRequestBody(
    request: Omit<GenerateRequest, "imageDataUrls">,
    images: ParsedImageInput[],
  ): Record<string, unknown> {
    const generationConfig: Record<string, unknown> = {
      responseMimeType: "application/json",
      responseSchema: request.responseSchema,
    };
    if (this.thinkingLevel) {
      generationConfig.thinkingConfig = { thinkingLevel: this.thinkingLevel };
    }
    const parts: Array<Record<string, unknown>> = images.map((image) => ({
      inlineData: { mimeType: image.mimeType, data: image.base64 },
    }));
    parts.push({ text: request.prompt });
    return {
      systemInstruction: { parts: [{ text: request.systemInstruction }] },
      contents: [
        {
          role: "user",
          parts,
        },
      ],
      generationConfig,
    };
  }

  private async generateJson(
    request: GenerateRequest,
    primaryTimeoutMs: number,
  ): Promise<{ raw: unknown }> {
    const images: ParsedImageInput[] = [];
    for (const dataUrl of request.imageDataUrls) {
      const image = parseImageDataUrl(dataUrl);
      if (!image) {
        throw new VisionProviderError("AI_UNAVAILABLE", MESSAGES.badImage, {
          upstreamDetail: "Provider received an invalid image data URL",
        });
      }
      images.push({ mimeType: image.mimeType, base64: image.base64 });
    }
    if (request.kind !== "staff" && images.length === 0) {
      throw new VisionProviderError("AI_UNAVAILABLE", MESSAGES.badImage, {
        upstreamDetail: "Provider received no images",
      });
    }

    const startedAt = this.now();
    const deadline = startedAt + this.timeoutMs;
    const models = [this.model, ...this.fallbackModels];
    const failures: Array<{ model: string; error: VisionProviderError }> = [];

    for (let index = 0; index < models.length; index += 1) {
      const model = models[index]!;
      const isFallback = index > 0;
      const now = this.now();
      const remainingMs = deadline - now;
      if (remainingMs <= 0) {
        if (failures.length > 0) break;
        throw new VisionProviderError("AI_TIMEOUT", MESSAGES.timeout, {
          upstreamDetail: "Gemini request deadline exceeded before attempt",
        });
      }

      // Every model gets a bounded slice of the shared budget. A slow primary cannot consume
      // the whole request: once its slice ends, the backup chain still has time to answer.
      const sliceMs = Math.max(1, Math.min(remainingMs, isFallback ? this.fallbackTimeoutMs : primaryTimeoutMs));
      const modelDeadline = now + sliceMs;
      try {
        const raw = await this.callModel({
          model,
          request,
          images,
          maxAttempts: isFallback ? 1 : this.maxAttempts,
          deadline: modelDeadline,
          startedAt,
        });
        return { raw };
      } catch (error) {
        if (!(error instanceof VisionProviderError)) throw error;
        failures.push({ model, error });
        const hasMoreModels = index < models.length - 1;
        const remainingAfterMs = deadline - this.now();
        if (
          hasMoreModels &&
          remainingAfterMs >= this.minFallbackBudgetMs &&
          canFallBackAfter(error)
        ) {
          continue;
        }
        if (failures.length > 1) {
          throw this.aggregateFailure(failures);
        }
        throw error;
      }
    }

    const lastFailure = failures[failures.length - 1];
    if (failures.length > 1) {
      throw this.aggregateFailure(failures);
    }
    throw (
      lastFailure?.error ??
      new VisionProviderError("AI_UNAVAILABLE", MESSAGES.unavailable, {
        upstreamDetail: "Gemini request failed without a response",
      })
    );
  }

  /** Combines every attempt into internal diagnostics while preserving the final error outcome. */
  private aggregateFailure(
    failures: Array<{ model: string; error: VisionProviderError }>,
  ): VisionProviderError {
    const last = failures[failures.length - 1]!.error;
    const detail = redactSecret(
      failures
        .map(({ model, error }, index) => {
          const label = index === 0 ? "primary" : "fallback";
          const reason = error.upstreamDetail ?? error.code;
          return `${label} ${model}: ${reason.slice(0, 220)}`;
        })
        .join("; "),
      this.apiKey,
    ).slice(0, 1000);
    return new VisionProviderError(last.code, last.message, {
      upstreamStatus: last.upstreamStatus,
      upstreamDetail: detail,
      retryAfterSeconds: last.retryAfterSeconds,
      cause: last.cause,
    });
  }

  private async callModel(options: {
    model: string;
    request: GenerateRequest;
    images: ParsedImageInput[];
    maxAttempts: number;
    deadline: number;
    startedAt: number;
  }): Promise<unknown> {
    const { model, request, images, maxAttempts, deadline, startedAt } = options;
    const url = `${this.baseUrl}/v1beta/models/${model
      .split("/")
      .map(encodeURIComponent)
      .join("/")}:generateContent`;
    const body = JSON.stringify(this.buildRequestBody(request, images));

    let lastError: VisionProviderError | undefined;

    for (let attempt = 1; attempt <= maxAttempts; attempt += 1) {
      // Each model attempt (and its primary retries) must finish before the model deadline.
      const remainingMs = deadline - this.now();
      if (remainingMs <= 0 || (attempt > 1 && remainingMs < MIN_RETRY_BUDGET_MS)) {
        throw (
          lastError ??
          new VisionProviderError("AI_TIMEOUT", MESSAGES.timeout, {
            upstreamDetail: "Gemini request deadline exceeded before attempt",
          })
        );
      }

      const attemptStartedAt = this.now();
      const controller = new AbortController();
      let timedOut = false;
      const timer = setTimeout(() => {
        timedOut = true;
        controller.abort();
      }, Math.max(1, remainingMs));
      const timeoutError = (cause?: unknown): VisionProviderError =>
        new VisionProviderError("AI_TIMEOUT", MESSAGES.timeout, {
          ...(cause !== undefined ? { cause } : {}),
          upstreamDetail: `Gemini request timed out after ${this.now() - attemptStartedAt}ms`,
        });

      let retryWaitMs = 0;
      try {
        let response: Response | undefined;
        try {
          response = await this.fetchImpl(url, {
            method: "POST",
            headers: {
              "content-type": "application/json",
              "x-goog-api-key": this.apiKey,
            },
            body,
            signal: controller.signal,
          });
        } catch (error) {
          if (timedOut) throw timeoutError(error);
          lastError = new VisionProviderError("AI_UNAVAILABLE", MESSAGES.unavailable, {
            cause: error,
            upstreamDetail: redactSecret(describeError(error), this.apiKey),
          });
          if (attempt < maxAttempts) retryWaitMs = this.retryDelayMs * attempt;
          else throw lastError;
        }

        if (retryWaitMs === 0 && response) {
          if (response.ok) {
            let payload: GeminiResponse;
            try {
              payload = (await response.json()) as GeminiResponse;
            } catch (error) {
              if (timedOut) throw timeoutError(error);
              throw new VisionProviderError("AI_INVALID_RESPONSE", MESSAGES.invalid, {
                cause: error,
                upstreamStatus: response.status,
                upstreamDetail: "Gemini response was not valid JSON",
              });
            }
            if (timedOut) throw timeoutError();
            return this.extractStructuredPayload(payload, request.kind, this.now() - startedAt, model);
          }

          const errorInfo = await this.readErrorInfo(response);
          if (timedOut) throw timeoutError();

          if (response.status === 429) {
            throw new VisionProviderError("QUOTA_EXCEEDED", quotaErrorMessage(errorInfo), {
              upstreamStatus: 429,
              upstreamDetail: errorInfo.message,
              retryAfterSeconds: errorInfo.retryAfterSeconds,
            });
          }
          if (errorInfo.apiKeyInvalid) {
            throw new VisionProviderError("API_KEY_INVALID", MESSAGES.invalidKey, {
              upstreamStatus: response.status,
              upstreamDetail: errorInfo.message,
            });
          }
          if (response.status === 404) {
            throw new VisionProviderError("AI_UNAVAILABLE", MESSAGES.unavailable, {
              upstreamStatus: response.status,
              upstreamDetail: errorInfo.message,
            });
          }
          if (response.status === 408 || response.status >= 500) {
            lastError = new VisionProviderError(
              "AI_UNAVAILABLE",
              response.status === 503 ? MESSAGES.busy : MESSAGES.unavailable,
              {
                upstreamStatus: response.status,
                upstreamDetail: errorInfo.message,
              },
            );
            if (attempt < maxAttempts) retryWaitMs = this.retryDelayMs * attempt;
            else throw lastError;
          } else {
            // Other 4xx responses (e.g. 400 INVALID_ARGUMENT) are not retried.
            throw new VisionProviderError("AI_UNAVAILABLE", MESSAGES.badImage, {
              upstreamStatus: response.status,
              upstreamDetail: errorInfo.message,
            });
          }
        }
      } finally {
        clearTimeout(timer);
      }

      if (retryWaitMs > 0) {
        const waitMs = Math.max(
          0,
          Math.min(retryWaitMs, deadline - this.now() - MIN_RETRY_BUDGET_MS),
        );
        if (waitMs > 0) await this.sleep(waitMs);
      }
    }

    throw (
      lastError ??
      new VisionProviderError("AI_UNAVAILABLE", MESSAGES.unavailable, {
        upstreamDetail: "Gemini request failed without a response",
      })
    );
  }

  private extractStructuredPayload(
    payload: GeminiResponse,
    kind: GenerateRequest["kind"],
    durationMs: number,
    model: string,
  ): unknown {
    this.recordUsage(payload, kind, durationMs, model);

    if (payload.error) {
      throw new VisionProviderError("AI_UNAVAILABLE", MESSAGES.unavailable, {
        upstreamDetail: redactSecret(
          `Gemini error payload: ${String(payload.error.message ?? payload.error.status ?? "unknown").slice(0, 300)}`,
          this.apiKey,
        ),
      });
    }

    const blockReason = payload.promptFeedback?.blockReason;
    if (blockReason && blockReason !== "BLOCK_REASON_UNSPECIFIED") {
      throw new VisionProviderError("AI_BLOCKED", MESSAGES.blocked, {
        upstreamDetail: `promptFeedback.blockReason=${blockReason}`,
      });
    }

    const candidate = payload.candidates?.[0];
    if (!candidate) {
      throw new VisionProviderError("AI_INVALID_RESPONSE", MESSAGES.invalid, {
        upstreamDetail: "Gemini response contained no candidates",
      });
    }

    const finishReason = candidate.finishReason ?? "";
    if (BLOCKED_FINISH_REASONS.has(finishReason)) {
      throw new VisionProviderError("AI_BLOCKED", MESSAGES.blocked, {
        upstreamDetail: `finishReason=${finishReason}`,
      });
    }
    if (finishReason && finishReason !== "STOP") {
      throw new VisionProviderError("AI_INVALID_RESPONSE", MESSAGES.invalid, {
        upstreamDetail: `finishReason=${finishReason}`,
      });
    }

    const text = (candidate.content?.parts ?? [])
      .filter((part): part is GeminiPart & { text: string } => typeof part?.text === "string" && part.thought !== true)
      .map((part) => part.text)
      .join("")
      .trim();

    if (!text) {
      throw new VisionProviderError("AI_INVALID_RESPONSE", MESSAGES.invalid, {
        upstreamDetail: "Gemini response contained no text parts",
      });
    }

    const raw = parseJsonLoose(text);
    if (raw === undefined) {
      throw new VisionProviderError("AI_INVALID_RESPONSE", MESSAGES.invalid, {
        upstreamDetail: "Gemini output was not parseable JSON",
      });
    }
    return raw;
  }

  private async readErrorInfo(response: Response): Promise<GeminiErrorInfo> {
    const info = await readGeminiErrorInfo(response);
    return { ...info, message: redactSecret(info.message, this.apiKey) };
  }

  private recordUsage(
    payload: GeminiResponse,
    kind: GenerateRequest["kind"],
    durationMs: number,
    model: string,
  ): void {
    if (!this.onUsage) return;
    const usage = payload.usageMetadata;
    try {
      this.onUsage({
        kind,
        model,
        promptTokens: usage?.promptTokenCount ?? 0,
        candidateTokens: usage?.candidatesTokenCount ?? 0,
        totalTokens: usage?.totalTokenCount ?? 0,
        durationMs,
      });
    } catch {
      // Usage logging must never break an AI request.
    }
  }
}
