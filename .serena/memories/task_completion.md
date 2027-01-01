# Task completion — V1 MVP + BYOK + 字体大小

状态：V1 MVP、BYOK（自带 Gemini 密钥）、结果「字体大小」设置、新版 `AQ.` 密钥格式兼容、复杂图片分析超时放宽均已完成并验证；已建 git 仓库并推送，已部署 Cloudflare Worker + Pages 并线上验证。

## 已验证
- `npm run check`（EXIT 0）：`typecheck`（shared/worker/frontend 全过）；`test` 共 25 文件 / **295 测试**（worker 8 文件 99 测 + frontend 17 文件 196 测）；`build`：frontend `vite build` 生成 dist（manifest.webmanifest、sw.js、workbox、16 条预缓存、无 runtimeCaching、navigateFallbackDenylist 含 /^\/api\//）+ `wrangler deploy --dry-run`（vars 仅 `GEMINI_MODEL`、`GEMINI_THINKING_LEVEL`、`CLIENT_RATE_LIMIT_PER_MINUTE`、`REQUEST_TIMEOUT_MS="75000"`、`ALLOWED_ORIGINS`，无 KV、无服务端 key）。
- BYOK API 冒烟（真实 `wrangler dev` + 本地 mock Gemini，无服务端 key）：health `{status,time}`、config 无 dailyRequestLimit/providerConfigured、OPTIONS 允许 `x-gemini-api-key`、缺失密钥 401 `API_KEY_REQUIRED`、格式错 401 `API_KEY_INVALID`（均不占额度）、verify-key 错 key 401 / 正确 key 200 `{valid:true}`、analyze/followup 200、每客户端第 9 次/分钟 429 `RATE_LIMITED` 带 `retryAfterSeconds` + `Retry-After`、额度用尽后缺/错 key 仍 401；worker/mock 日志均不含密钥，响应不含密钥。
- BYOK + 字体大小浏览器冒烟（真实 headless Chrome 390×844 CDP 对 `vite preview` 构建产物）：落地页无 key 横幅 + 前往设置 → 设置页 7 卡片（AI 密钥/目标语言/字体大小/位置/上下文偏好/历史记录/关于与隐私）、无横向溢出 → 非法格式本地拒绝不写入 → 测试草稿 key 不保存 → 保存后仅显示末 4 位、输入框保持 password、页面文本不泄露完整 key、显示/隐藏切换 → 选「特大」预览 21px+ 并持久化 `responseFontSize:"xlarge"` → 保存 key 后横幅消失 → 上传真实 JPEG → 预览 → 分析 → 结果页 `data-font-size="xlarge"`、标题 ≥34px、摘要 ≥23px → 推荐追问回答 ≥21.5px、chips ≥18px → 返回历史、SW active 且预缓存 → 刷新后 key/字号/历史保留、重新打开历史仍为 xlarge；控制台无错误、无异常。

- 线上部署验证（Node fetch + 真实 headless Chrome 390×844 CDP 对 `https://look-understand.pages.dev`，2027-01-01）：Pages `/` 200 且 bundle 含 Worker 地址与最新构建 hash、`sw.js` 预缓存、`manifest.webmanifest` 200；Worker `/api/health` 200 `{status,time}`、`/api/config` 200；CORS 预检对 `https://look-understand.pages.dev` 回 204 并允许 `x-gemini-api-key`，`https://evil.example` 不回 ACAO；无 key 的 `/api/analyze`、`/api/verify-key` → 401 `API_KEY_REQUIRED` + CORS + no-store + x-request-id；**伪造但格式合法的 key 调 `/api/verify-key` 真实到达 Gemini 上游并映射为 401 `API_KEY_INVALID`**（无密钥泄露、无 CORS 问题）；生产浏览器冒烟：落地页无 key 横幅、设置 7 卡片、字体 大号→特大（预览 ≥21px、持久化 xlarge、无横向溢出）、在线「测试密钥」显示中文无效提示且草稿 key 不写入/不泄露、SW active + 预缓存、刷新后字号保留；控制台唯一错误是预期的 `/api/verify-key` 401 资源日志。

- 新版 Gemini 密钥（`AQ.` 前缀，典型 53 位、可能更长）支持修复：`shared/src/apiKey.ts` 格式白名单放宽为 `[A-Za-z0-9_.-]`（20–200 位），允许 `AQ.` 中的点；空格、`*`（AI Studio 列表遮盖显示）等仍被拒绝；前端错误文案更新为「20–200 位字母、数字、点（.）、下划线或连字符」；Worker/前端测试新增 `AQ.` 密钥校验、仅通过 `x-goog-api-key` / `x-gemini-api-key` 请求头发送、URL/body/日志不回显等用例。
- `AQ.` 修复后的线上验证（2027-01-01，`wrangler tail --format json` 抓取 Worker 日志 + 线上浏览器冒烟）：伪造 `AQ.` 密钥（`AQ.Ab8RN6FakeDeployCheck_0123456789abcdefghijklmn`）调 `/api/verify-key` → 401 `API_KEY_INVALID`，Worker 日志 `durationMs: 73`、`upstreamStatus: 401`、`detail: UNAUTHENTICATED: API key not valid`（证明通过格式校验并真实到达 Gemini）；含 `*` 的畸形 `AQ.` 密钥 → `durationMs: 0`、无 `upstreamStatus`（本地拒绝）；生产 headless 冒烟 `PASS prod new-format AQ. key passes local format validation`、`PASS prod live key test rejects fake AQ. key via deployed Worker CORS`、草稿 key 不保存/不泄露、字号与 SW 仍正常；控制台仅预期 401 资源日志。尝试用「第 9 次请求 429」证明限流未复现（客户端限流在 isolate 内存中，多 isolate 轮换导致），非格式问题。

- 线上真实密钥分析偶发「AI 服务暂时不可用 / 无响应」排查与修复（2027-01-01，`wrangler tail --format json` 抓取 Worker 日志）：用户真实 `AQ.` 密钥可用（verify-key 200 / 109ms）；/api/analyze 3 次成功分别耗时 9.7s、9.0s、38.3s，4 次失败全部是 Worker 在 45s 触发 `AI_TIMEOUT`（`durationMs` 约 45,000ms，`detail: "Gemini request timed out"`），说明难识别图片（如肉丸）Gemini 3.8 Flash 思考超过 45s；此前「AI 服务暂时不可用」对应偶发上游 5xx/网络失败（`AI_UNAVAILABLE`，重试 1 次后仍失败）。修复：Worker 默认/`wrangler.toml` `REQUEST_TIMEOUT_MS=75000`（75s，低于 Cloudflare 出站 fetch ~90s 截断；`DEFAULT_REQUEST_TIMEOUT_MS=75_000`）；前端 `DEFAULT_TIMEOUT_MS=110_000`（留 35s 余量接收 Worker 超时错误）；`AI_TIMEOUT` 文案统一为「AI 响应超时了，请稍后重试。」并给出「复杂图片分析时间会更长；请点击「重试」再试一次，或换一张主体更清晰的照片。」提示；分析等待页进度文案新增「图片较复杂，AI 正在仔细分析…」并改提示为「通常需要 10–30 秒，复杂图片可能更久，请保持页面开启」。测试更新 config 默认 75,000、gemini/errors/TranslatePage 超时文案与提示，新增 TranslatePage 超时错误用例（worker 99 + frontend 196 全过）。

## 未验证 / 已知限制
- **未用真实有效 Gemini 密钥完成线上 analyze/followup**（没有真实用户密钥；线上仅验证了伪造 key 被真实 Gemini 拒绝并映射 401）。首次用真实 key 时先在设置页点「测试密钥」，再确认 `GEMINI_MODEL=gemini-3.8-flash` 可用（不可用则改 `worker/wrangler.toml` 的 `GEMINI_MODEL` 并重新部署）。
- 客户端限流（8 RPM）在 isolate 内存中，多 isolate/重启会重置；这是 BYOK 下的滥用缓冲，不是额度控制，费用由用户自己的 Gemini 项目承担。
- 未在真实 iOS Safari / Android Chrome 设备上安装 PWA 或测试相机/定位/TTS（仅 jsdom 单测 + 桌面 Chrome headless）。

## 部署记录（2027-01-01）
- **Git**：公开仓库 <https://github.com/Jingru5/world_interpreter>（Jingru5，默认分支 `main`）；初始提交 `0b60e3c`（131 文件；已忽略 node_modules/dist/.wrangler/.dev.vars）。凭据来自 Windows 凭据管理器（`git credential fill`，GitHub 用户 `Jingru5`，token 含 `repo` scope）。
- **Worker**：`look-understand-api` → <https://look-understand-api.<subdomain>.workers.dev>（最新 Version ID `aba4b127-2453-47e3-8ab6-2a14549b9efe`，含 75s 超时修复；此前部署 `0505bfaa-b87c-4fde-9ce5-de429715973d` 含 `AQ.` 密钥格式修复、`ba480e0b-53f0-4f53-920b-d95472627814` 初始版本）；vars：`GEMINI_MODEL=gemini-3.8-flash`、`GEMINI_THINKING_LEVEL=low`、`CLIENT_RATE_LIMIT_PER_MINUTE=8`、`REQUEST_TIMEOUT_MS=75000`、`ALLOWED_ORIGINS=https://look-understand.pages.dev,http://localhost:5173,http://localhost:4173`；无 secret、无 KV。
- **Pages**：项目 `look-understand`（production branch `main`）→ <https://look-understand.pages.dev>（最新部署别名 `https://05996b50.look-understand.pages.dev`，bundle `index-BunPrP3i.js`（sha256 前缀 f30df3ac95941d22，与线上一致），含 75s 等待提示与 110s 客户端超时；此前部署别名 `https://082504d2.look-understand.pages.dev` bundle `index-CZhiALRy.js` 含 `AQ.` 提示文案、`https://6b58bfaa.look-understand.pages.dev`）；构建命令 `$env:VITE_API_BASE_URL="https://look-understand-api.<subdomain>.workers.dev"; npm run build -w frontend`，上传 `frontend/dist` 12 个文件。首次创建项目用了 `npx wrangler pages project create look-understand --production-branch=main --force`。
- 重部署流程见 `mem:suggested_commands` 的「Git / 部署」；README 已写入线上地址与实际部署步骤。

## 后续可做
- 每次改 `VITE_API_BASE_URL` 或 `ALLOWED_ORIGINS` 后重新构建前端并部署 Pages、重新部署 Worker。
- 文档在根 `README.md`；新增功能后同步更新 `mem:frontend_app` / `mem:worker_backend` / `mem:conventions`。
