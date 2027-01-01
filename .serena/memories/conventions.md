# Conventions & invariants

## 隐私 / 安全（不可回退）
- BYOK：用户 Gemini 密钥只保存在本机 `localStorage["lu.settings.v1"].apiKey`；每次请求通过 `x-gemini-api-key` 请求头发给 Worker，Worker 仅用于该次上游 Gemini 调用（`x-goog-api-key`）。密钥**绝不**进入请求体、URL、Cookie、日志、错误信息、`UserContext`、Prompt 或历史；Worker 不保存、不回显；没有服务端兜底密钥（不要恢复 `GEMINI_API_KEY`）。
- `/api/analyze`、`/api/followup`、`/api/verify-key` 都先读密钥：缺失/空白 → 401 `API_KEY_REQUIRED`；格式不符（`shared/src/apiKey.ts`：20–200 位 `[A-Za-z0-9_.-]`，点用于 Google AI Studio 新版 `AQ.…` 密钥，同时兼容旧版 `AIza…`；带空格、`*` 等字符仍拒绝）→ 401 `API_KEY_INVALID`；两者都在限流之前且不消耗客户端额度。前端 `requireApiKey` 也会在发请求前本地抛出同名 `ApiClientError`。
- 上游无效密钥（401/403、`API_KEY_INVALID` 标记、消息匹配 `/API_KEY_INVALID|API key not valid/i`）统一映射 401 `API_KEY_INVALID`；任何上游/错误细节经 `redactSecret(text, secret)` 脱敏。`/api/health` 不泄露密钥或上游细节（只有 `{status:"ok", time}`）。
- 日志只记 route、requestId、outcome、status、durationMs、token 用量、图片字节数、scene 等元数据；**禁止**记录图片、问题文本、AI 内容、位置、密钥。`UserContext` 永不包含经纬度。
- Worker 不持久化图片或 AI 结果；历史仅存浏览器 IndexedDB（最多 30 条），设置存 `localStorage["lu.settings.v1"]`。
- 定位：自动定位默认开启，但只在用户点「获取当前位置」或 Permissions API 已显示 `granted` 时读取；坐标四舍五入到 2 位小数后只用于 BigDataCloud 反向地理编码（localityLanguage=zh），不存储/不上传坐标。位置优先级：锁定手动 > 自动检测 > 旧手动 > 过期自动 > 未知（`{country:"未知",region:"",source:"manual"}`）。
- 时间/季节来自设备时钟与时区；南半球国家用反转季节列表；国家未知时省略 `season`。
- 用户密钥注意事项（README 与设置页均有）：localStorage 在设备解锁时可被读取；建议专用 Google Cloud 项目 + 配额/预算；不要设 HTTP referrer / IP 限制（Worker 转发）；HTTPS 必需。

## API / Worker
- 响应 envelope：`{ok:true,data,meta?}` / `{ok:false,error:{code,message,retryAfterSeconds?}}`；全部带 `Cache-Control: no-store` 与 `X-Request-Id`；错误 message 始终为简体中文、不暴露内部细节。`meta` 只有 `{requestId}`。
- 错误码：`API_KEY_REQUIRED` 401、`API_KEY_INVALID` 401、INVALID_REQUEST 400、INVALID_IMAGE 400、IMAGE_TOO_LARGE 413、PAYLOAD_TOO_LARGE 413、IMAGE_UNCLEAR 422、AI_BLOCKED 422、RATE_LIMITED 429、QUOTA_EXCEEDED 429、AI_UNAVAILABLE 502、AI_TIMEOUT 504、AI_INVALID_RESPONSE 502、NOT_FOUND 404、INTERNAL 500；前端另有 NETWORK_ERROR / TIMEOUT / ABORTED / BAD_RESPONSE。无 `AI_NOT_CONFIGURED`、无 `remainingDaily`、无日/全局限流。
- 请求体上限 6MB；图片只收 jpeg/png/webp data URL 且校验 magic bytes。仅客户端限流（hash IP 固定窗口 8 RPM，`analyze`/`followup`/`verify-key` 共用，isolate 内存）。
- CORS：allowlist 回 `Access-Control-Allow-Origin`；`access-control-allow-headers: content-type, x-gemini-api-key`；OPTIONS 预检 204。
- Gemini：默认 `gemini-3.8-flash` + `thinkingLevel: low`；有序备用模型列表 `GEMINI_FALLBACK_MODELS` 默认 `gemini-3.6-flash,gemini-3.5-flash-lite,gemini-3.1-flash-lite`（按 AI Studio 免费层配额挑选，空/off/none/false 关闭，逗号分隔去重、排除主模型，最多 8 个；旧 `GEMINI_FALLBACK_MODEL` 单项别名仅在新变量未设置时生效）；`POST {base}/v1beta/models/{model}:generateContent`，header `x-goog-api-key`；结构化输出用 `responseMimeType: application/json` + `responseSchema`（`worker/src/ai/responseSchemas.ts`，全属性 required，可空项用 nullable 再由 Zod 归一化）；**不要**发送 temperature/top_p/top_k；过滤 `thought: true` 的 parts；主模型对网络错误/408/5xx 最多重试 1 次（总 attempts=2，429 不重试），之后若为 404/408/429/5xx/网络失败或模型时间片内超时（且总预算仍足）则按顺序逐个尝试备用模型各 1 次（无效密钥/400/内容拦截/结构错误不降级，一旦某模型出现非可用性错误立即停止后续降级）；所有尝试共享 `REQUEST_TIMEOUT_MS=90000` 总预算（`deadline`），并在总预算内按模型分片：分析主模型 65s、追问主模型 40s、每个备用模型 25s（`DEFAULT_*_PRIMARY_TIMEOUT_MS`/`DEFAULT_FALLBACK_ATTEMPT_TIMEOUT_MS`，构造参数可覆盖；超过分片则中止当前模型、在总预算仍剩 ≥1000ms 且为可降级错误时尝试下一模型；成功响应体读取也在分片计时内）；429 解析 `error.details` 的 `QuotaFailure.violations[].quotaId` 区分每日额度/频率限制文案，并从 `Retry-After` 或 `RetryInfo.retryDelay` 读取等待秒数；5xx 最终失败 503 用「AI 服务当前繁忙，请稍后重试。」；失败详情按 `primary <model>: ...; fallback <model>: ...` 汇总所有已尝试模型（单段截断、整体脱敏、上限 1000 字），最终错误码/文案/retryAfter 取最后一个模型；超时详情含 `timed out after <ms>ms`；usage 记录实际成功模型；前端客户端超时 130s，必须大于 Worker 超时以免浏览器先中断；前端 `describeError(error, kind)` 对分析/追问给出不同的超时提示（追问不显示「复杂图片分析」）。映射 blocked/finishReason → AI_BLOCKED / IMAGE_UNCLEAR 等。验证密钥走轻量 `GET {base}/v1beta/models/{encoded-model}`（`verifyGeminiApiKey`，不发送图片）。
- Provider 抽象 `VisionProvider.analyze({image, context, language})` / `.followup({image, previousResult, question, context})`，与前端及 Hono 解耦；`createApp` 支持注入 `fetchImpl, now, sleep, logger, createProvider(config, apiKey)`（真实 `GeminiVisionProvider` 每请求按用户 key 新建）。
- 场景解读（核心产品行为）：单次 `analyze` 调用内由 Gemini 自动判定 8 类场景（`SCENE_TYPES`：restaurant/grocery/medicine/museum/manual/sign/nature/general），不询问用户、不二次调用；`worker/src/prompts/scenes.ts` 的 `SCENE_DETECTION_BLOCK` + 8 个 `SCENE_PLAYBOOKS` 决定分节内容结构（`sections[]` 自由 heading/content，前端动态渲染，无按场景硬编码模板；场景只决定 emoji/标签与 prompt playbook/安全规则）；`evidenceLevel` low 时前端显示重新拍摄提示 + 「重新拍摄」按钮（调 `onClose` 回落地页）；`followUpSuggestions` 自动生成，追问复用原图与 previousResult。医药/自然/标识/博物馆提示词要求谨慎并标注不确定性；DIN 等编号仅识别不视为核实。

## 前端
- 设置键 `lu.settings.v1`；`Settings` 含 `apiKey`（仅保留格式合法的 key）、`responseFontSize`（`"normal" | "large" | "xlarge"`，默认 normal，仅显示用，不发给 AI）；`loadSettings` 对未知/损坏字段回退默认。公开配置通过 `/api/config` 获取并与 `DEFAULT_PUBLIC_CONFIG` 合并；API 基础地址来自 `import.meta.env.VITE_API_BASE_URL ?? ""`。
- 本地用量估算 `lu.usage.v1`：仅含 `{day, count, quotaNotice?: {kind, recordedAt}}`（无图片/问题/AI 内容/密钥）；`day` 为 `America/Los_Angeles` 日期（Gemini 每日配额在太平洋时间午夜重置），跨日加载自动归零；`trackAiUsage` 只在本地 key 格式合法时计入一次（覆盖 analyze/followup，verify-key 不计），成功清 quotaNotice，`QUOTA_EXCEEDED`/`RATE_LIMITED` 记录 `daily|rate|unknown`（不存消息原文）。落地页只显示「本浏览器今日已使用 N 次」近似计数 + Google AI Studio 配额链接（`https://aistudio.google.com/rate-limit`）+ 免责声明，**不得**显示或暗示真实剩余额度（Gemini API 无查询剩余额度的公开接口）；保留设置页/错误中的精确 429 文案与等待提示。`useDailyUsage` 在自定义事件、`storage` 事件、focus、可见性变化时刷新。
- API 客户端：`analyzeImage(input, { apiKey, ...requestOptions })`、`askFollowup(input, { apiKey, ... })`、`verifyApiKey(apiKey, options?)`（GET `/api/verify-key`，无 body）；只把 key 放 `API_KEY_HEADER`，`requireApiKey` 先 trim+校验格式；错误码与 Worker 对齐。
- 结果字号：`ResultView` 根节点 `data-font-size={fontSize}`（dialog aria-label="识别结果"）；CSS 用 `.overlay[data-font-size="large"|"xlarge"] .title/.answer/...` 放大 AI 标题、原文/译文、摘要、分节、注意事项、追问问题/回答/错误/建议、输入框等（base→large ≈+18%，xlarge ≈+38%）。设置页「字体大小」卡片（radiogroup `aria-label="AI 回复字体大小"`，选项 标准/大号/特大，预览 `aria-label="字号预览"` 带 `data-size`）。
- 密钥缺失/无效错误（`API_KEY_REQUIRED`/`API_KEY_INVALID`）在 `describeError` 中不可重试，hint 指向「设置 → AI 密钥」。`TranslatePage` 无 key 时显示 `role=status` 横幅 + 「前往设置」；`AnalyzingView` 密钥错误标题「需要设置 AI 密钥」+ 前往设置/换一张；`ResultView` 追问错误显示前往设置（密钥错误时）+ 重试。`App.openSettings` 关闭结果层并切到设置标签。
- `getUserMedia` 流必须在关闭/离开/完成时释放；覆盖层打开时锁定 body 滚动；`ResultView` 警告区 `<aside aria-label="注意事项">`，追问记录 `<ol aria-label="追问记录">`，推荐追问 `role=group aria-label="推荐追问"`。
- 追问返回无新建议时保留上一轮建议；结果页只在用户发起追问后才 `scrollIntoView`。
- TTS：`SpeechSynthesisUtterance` `zh-CN`，语音打分 zh-CN > zh-Hans > zh-SG > 任意 zh；无中文语音时提示；卸载时 cancel。
- PWA：`injectRegister:false`，`main.tsx` 调 `registerSW({immediate:true})`；无 `runtimeCaching`；`navigateFallbackDenylist:[/^\/api\//]`；manifest 全屏 standalone/portrait/#F5F1E8。

## 测试约定（踩过的坑）
- 文件选择测试用 `userEvent.setup({ applyAccept: false })` 绕过 accept 过滤（不是第三参数）。
- `frontend/src/test/setup.ts` 无条件 stub `URL.createObjectURL/revokeObjectURL`（jsdom 31 + Vitest 读不了 blob）；每个测试后 cleanup + 清 localStorage；`restoreMocks: true`、`css: false`。`SettingsPage` 测试里同名 radio（解释风格与字体大小的「标准」）需用 `within(radiogroup)` 限定。
- 需要完整 `ImagePolicy` 时用 `DEFAULT_PUBLIC_CONFIG.image`（含 `maxUploadBytes`），不要用 `IMAGE_POLICY`。
- 测试文件被 `tsc` 严格检查（noUnusedLocals、noUncheckedIndexedAccess），测试代码也要类型干净；IndexedDB 测试用 `fake-indexeddb`。
- Worker 测试辅助在 `worker/test/helpers.ts`：`TEST_API_KEY`、`TEST_INVALID_API_KEY`、`apiKeyHeaders`、`authPost`、`authGet`、`makeEnv()`（无服务端 key）。
- 某些组合测试（如压缩映射）用内存 stub fetch / 假恒等压缩模块 `vi.mock`；集成测试在 `frontend/src/App.test.tsx`。
- 工具限制：`write` 单次内容过大会失败（约 7–8K 字符），大文件分块写；PowerShell 复杂 Node 脚本用单引号 here-string 管道给 `node -`。
