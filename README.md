# Look & Understand

**简体中文** | [English](README.en.md)

> 看见什么，就理解什么。

AI 视觉翻译与场景解读 PWA：拍下或上传一张照片，自动识别场景（菜单、商品、药品、展品、说明书、标识、花草等），用简体中文翻译并解读关键信息，支持朗读结果与结合图片的追问。

本仓库是 V1 MVP 的完整实现：React + Vite PWA 前端、Cloudflare Workers 后端、共享类型包，以及一个可替换的 Gemini 视觉 Provider。

应用采用 **BYOK（自带密钥）** 模式：每位用户在自己的浏览器「设置 → AI 密钥」中填写从 [Google AI Studio](https://aistudio.google.com/apikey) 申请的 Gemini API Key。密钥只保存在本机浏览器（`localStorage`），每次请求通过 `x-gemini-api-key` 请求头发给 Worker，再由 Worker 用于这一次 Gemini 调用；**Worker 不保存任何服务端密钥，也不会记录或存储用户的密钥**，因此部署者无需承担 AI 调用费用。

**在线版本**：前端 <https://look-understand.pages.dev> · 源码仓库 <https://github.com/Jingru5/world_interpreter>。

## 功能概览

- **翻译（默认页）**：点击取景框卡片「对准 · 拍摄 · 理解」打开后置摄像头拍照，或上传照片（最多 4 张，可加拍背面/下一页）→ 预览并可选「文字增强（高清）」→ 压缩 → 分析 → 动态结果页；取景框本身就是拍摄按钮（不再有重复的独立拍照按钮）；最近识别最多展示 3 条。
- **界面与翻译语言统一**：一个设置同时决定应用界面语言和 AI 的翻译/解释语言（结果、追问回答、沟通卡翻译与界面标签），默认简体中文，当前支持简体中文 / English。可在翻译页右上角或「设置 → 应用与翻译语言」切换，选择保存在本机 `lu.settings.v1` 的 `targetLanguage` 并立即生效（无需刷新）；页面标题、`<html lang>`、错误提示、朗读、定位与相对时间等界面文案同步切换。识别原文仍保留原语言。
- **今日用量提示（本机估算）**：翻译页显示「本浏览器今日已使用 N 次」，仅粗略统计本浏览器带有效格式密钥发起的图片分析、追问与沟通卡翻译（按太平洋时间午夜重置），并附 Google AI Studio 官方配额链接及「实际配额以 Google AI Studio 为准」的说明。Gemini API 不提供查询剩余额度的接口，因此这里不显示也无法显示真实剩余额度；最近一次请求若返回 429，会额外提示是每日额度可能用完还是请求频率受限。
- **自动场景解读**：一次 Gemini 多模态调用自动判定 8 类场景（餐厅、超市、药品、博物馆、说明书、标识、自然、其他），用户无需选择类别；按对应场景 playbook 组织分节内容（如菜单的食材/口味/做法/价格、超市食品的用途/吃法/配料/营养、药品的成分/适应症/用法/禁忌与核验提醒、说明书的按键/步骤/故障代码等），并自动生成结合当前图片的追问建议。
- **结论先行的大字结果页**：结果页最上方先显示「先看结论」大字卡片（一句话结论 `bottomLine` + 2–4 条关键要点 `keyPoints`），随后是语音朗读与给店员看的入口；详细说明、原文/译文、检测对象和可展开的原图放在后面。旧历史记录没有新字段时自动回退显示摘要；字号设置同样放大结论卡片；识别把握低时仍显示重新拍摄提示和「重新拍摄」按钮；没有按场景硬编码的模板。
- **多图拍摄 / 多页多面识别**：一次分析最多 4 张照片（正反面、配料表、说明书多页、信件/账单多页等），预览页可继续拍照、从相册添加、切换或删除单张；全部照片按顺序一起发给 Gemini 综合解读，追问也会带上全部已保存照片；历史记录显示照片张数。
- **多物品照片（合集模式）**：一张照片里有多个可分别识别的物品（如桌上的多道菜、货架/桌上的多件商品、多盒药品、多个展品或标识）时，模型会自动进入合集模式：`detectedObjects` 列出全部可辨认物品（最多 6 个），`title` 使用带数量的合集标题（如「3 件商品」/「3 道菜」），`bottomLine` 用一句话概括整体并突出最重要的提醒，`sections` 按物品逐项分节（每节以物品名作标题，说明是什么及关键信息/警示，最多 6 个主要物品 + 最多 1–2 个共同的注意事项节，共 2–8 节），每条事实（名称、配料、剂量、价格、警示）都明确归属对应物品。超过 6 个物品时覆盖最清晰/最显眼的 6 个并明确说明其余未单独展开。单主体照片与印刷菜单（按一份菜单文件处理）保持原有结构；多张照片仍按同一主体的不同面/页合并。沿用现有结果页、历史记录与沟通卡结构（无需迁移数据）；追问会保留全部物品信息并按物品分别回答。
- **给店员/医生的沟通卡**：分析结果附带当地语言沟通卡（默认按用户所在国家/地区的当地语言生成：先说明来意的问候语 + 2–4 句场景化短语，如问过敏原/推荐/位置/用法），全屏大字展示并用匹配当地语言的语音朗读；**每句当地语言下方同时显示完整的目标语言译文（简体中文界面标为「中文意思」，English 界面显示 Meaning 与英文翻译）**，让用户清楚知道自己在问什么、给对方看什么；还可以输入当前界面语言的短句（中文界面输入中文，英文界面输入英文），通过 `POST /api/staff-message` 即时翻译成当地语言大字卡片并保留原文对照（计入本机今日 AI 用量，不保存到历史）。
- **朗读结果**：浏览器 `SpeechSynthesis`（按当前界面语言优先选择中文或英文语音），支持暂停 / 继续 / 停止；沟通卡使用对应当地语言的语音。
- **追问**：推荐问题 + 自由输入，展示追问记录、加载态、按当前界面语言本地化的错误提示与重试；问题长度受服务端配置限制；追问会复用该次分析的全部图片。
- **设置**：AI 密钥（密码框输入、显示/隐藏、保存、清除、测试密钥、仅显示末 4 位）、应用与翻译语言（界面与 AI 翻译/解释共用，默认简体中文，可选 English；翻译页右上角也可切换）、字体大小（标准 / 大号 / 特大，带实时预览，只改变识别结果与追问回答的显示字号，方便长辈阅读，不会发送给 AI）、自动定位 / 手动位置（可锁定）、上下文偏好（简洁 / 标准 / 详细 + 文化背景、日期时间、季节、当地活动）、历史记录（二次确认清除）、关于与隐私、服务状态检查。
- **未设置密钥时**：翻译页会显示提示与「前往设置」入口，不会发起分析请求；密钥无效时按当前界面语言给出错误说明与「前往设置」入口。
- **本地历史**：可选保存在 IndexedDB（最多 30 条，含压缩图与缩略图），仅保存在本机浏览器。
- **PWA**：可安装到 iOS Safari 主屏幕与 Android Chrome；Service Worker 只预缓存应用外壳，**不缓存 `/api` 请求**。

## 技术栈与目录

| 路径 | 说明 |
| --- | --- |
| `shared/` | `@look-understand/shared`：纯 TypeScript 类型、常量、默认配置（无构建步骤） |
| `worker/` | Cloudflare Worker（Hono + Zod + Wrangler + Vitest）：API、Gemini Provider（按请求使用用户密钥）、Prompt、客户端限流 |
| `frontend/` | React 19 + Vite 8 + TypeScript + vite-plugin-pwa + CSS Modules（Vitest + Testing Library） |

npm workspaces 单仓库，无数据库、无账号体系、无云端图片存储、无服务端密钥。

## 环境要求

- Node.js **≥ 22.19**（`.nvmrc` 为 `22`；本项目在 Node 22.23.1 / npm 10.9.8 上开发与验证）。
- npm ≥ 10。
- 一个 Gemini API Key，由使用者本人在应用的「设置 → AI 密钥」中填写（[Google AI Studio](https://aistudio.google.com/apikey) 免费申请）。没有 Key 也能启动前端与 Worker、浏览界面和设置，但分析请求会被前端拦截或由 Worker 返回 `API_KEY_REQUIRED`（401）。
- Wrangler 已作为 `worker` 的开发依赖安装，无需全局安装。

## 快速开始

```bash
npm install

# 可选：如需覆盖本地 Worker 变量（例如指向本地 mock Gemini），
# 复制 worker/.dev.vars.example 为 worker/.dev.vars 后取消注释并修改。
# 不要把任何 Gemini API Key 写进 .dev.vars、wrangler.toml 或前端环境变量。

npm run dev
```

- 前端：<http://localhost:5173>（Vite 开发服务器，`/api` 代理到 `http://127.0.0.1:8787`）
- Worker：<http://127.0.0.1:8787>（`wrangler dev`）
- 打开应用 → 「设置」→「AI 密钥」，粘贴你的 Gemini API Key →「测试密钥」→「保存」，即可在「翻译」页上传照片。
- 预览生产构建：`npm run build -w frontend && npm run preview -w frontend`（<http://localhost:4173>，同样代理 `/api`）

> 手机真机调试相机需要 HTTPS 或 localhost；如需局域网访问，请自行配置 HTTPS 隧道或使用部署后的 Pages 地址。密钥通过 HTTPS 传输，请勿在非 HTTPS 的公网地址上输入密钥。

## 常用脚本

在仓库根目录执行：

| 命令 | 作用 |
| --- | --- |
| `npm run dev` | 同时启动 Worker（8787）与前端（5173） |
| `npm run dev:worker` / `npm run dev:frontend` | 单独启动后端 / 前端 |
| `npm run typecheck` | 依次类型检查 `shared`、`worker`、`frontend` |
| `npm run test` | 依次运行 Worker（Vitest）与前端（Vitest + jsdom）测试 |
| `npm run build` | 构建前端（含 PWA）并执行 `wrangler deploy --dry-run` 校验 Worker |
| `npm run check` | `typecheck` + `test` + `build` |
| `npm run deploy:worker` | 部署 Worker（`wrangler deploy`） |

子包脚本：`npm run icons -w frontend`（重新生成 PWA 图标，依赖 `sharp`）、`npm run preview -w frontend`、`npm run test:watch -w worker` / `-w frontend`。

## 配置

### Worker 环境变量（`worker/wrangler.toml` 的 `[vars]`）

| 变量 | 默认值 | 说明 |
| --- | --- | --- |
| `GEMINI_MODEL` | `gemini-3.8-flash` | 主 Gemini 模型；可按需修改（也会用于「测试密钥」的模型查询） |
| `GEMINI_FALLBACK_MODELS` | `gemini-3.6-flash,gemini-3.5-flash-lite,gemini-3.1-flash-lite` | 有序备用模型列表（逗号分隔，最多 8 个，去重并忽略与主模型相同的项）：主模型返回 404/408/429/5xx（如 503 需求过高、密钥配额/频率受限）、网络失败，或在自身时间片内超时且总预算仍充足时，按顺序各尝试一次；各模型配额独立（按 AI Studio 免费层：`gemini-3.6-flash` 5 RPM/250K TPM/20 RPD、`gemini-3.5-flash-lite` 15 RPM/250K TPM/500 RPD、`gemini-3.1-flash-lite` 15 RPM/250K TPM/500 RPD，合计约 40 RPM / 1040 RPD）；设为空、`off`、`none` 或 `false` 关闭；旧变量 `GEMINI_FALLBACK_MODEL` 在新变量未设置时仍作为单项兼容别名生效。备用请求仍只使用请求头中的用户密钥 |
| `GEMINI_THINKING_LEVEL` | `medium` | `minimal` / `low` / `medium` / `high`；默认 `medium`（实际对比 low/medium 后答案质量明显更好；如更看重速度可改为 `low`）；设为空、`off`、`none` 或 `false` 时不发送 `thinkingConfig` |
| `CLIENT_RATE_LIMIT_PER_MINUTE` | `8` | 每个客户端（按 CF 连接 IP 哈希）每分钟请求上限，`/api/analyze`、`/api/followup`、`/api/verify-key` 共用；缺少或格式错误的密钥不计入 |
| `ALLOWED_ORIGINS` | `http://localhost:5173,http://localhost:4173` | 允许跨域调用的前端源（逗号分隔，`*` 表示全部）；CORS 允许 `content-type` 与 `x-gemini-api-key` 请求头 |
| `MAX_IMAGE_BYTES`（可选） | `3000000` | 单张图片解码后字节上限（50,000 – 10,000,000） |
| `REQUEST_TIMEOUT_MS`（可选） | `90000` | 单次分析/追问的 Gemini 总超时预算（3,000 – 110,000），含主模型重试与所有备用模型。总预算内按模型分片：分析主模型最多 65 秒、追问主模型最多 40 秒、每个备用模型最多 25 秒；主模型过慢时提前切换备用模型，避免追问一直等到总超时。需小于前端请求超时（130,000） |
| `GEMINI_API_BASE_URL`（可选） | `https://generativelanguage.googleapis.com` | 仅用于代理或本地 mock 调试 |

**密钥（BYOK）**：Worker 不再读取 `GEMINI_API_KEY`，也没有 `DAILY_REQUEST_LIMIT` / `GLOBAL_RATE_LIMIT_PER_MINUTE` / `USAGE_KV` 等配置。所有 `/api/analyze`、`/api/followup`、`/api/verify-key` 请求必须在 `x-gemini-api-key` 请求头携带用户自己的 Gemini API Key（20–200 位字母、数字、点（.）、下划线或连字符，兼容旧版 `AIza…` 与 Google AI Studio 新版 `AQ.…` 密钥）。Worker 会校验格式、按请求创建使用该密钥的上游请求，并把它放在 `x-goog-api-key` 请求头发给 Gemini；密钥不会进入请求体、URL、Cookie、日志、错误信息或 `UserContext`。上游返回 401/403 或无效密钥响应时，Worker 统一映射为 `API_KEY_INVALID`（401）并去除任何密钥片段。

**用户密钥的注意事项**（设置页也有同样说明）：

- 密钥保存在浏览器 `localStorage`（`lu.settings.v1`），仅本机可见；设备解锁状态下可被能访问该浏览器配置的人读取，公用设备请用后「清除」。
- 建议在 Google Cloud 中为它单独建一个项目，并设置配额或预算上限，避免被滥用产生费用。
- 不要给该密钥设置「网站引用来源（HTTP referrer）」或 IP 地址限制：请求由 Worker 服务器转发，浏览器端限制会导致密钥无法使用。

### 前端构建期环境变量

| 变量 | 默认值 | 说明 |
| --- | --- | --- |
| `VITE_API_BASE_URL` | 空（同源 `/api`） | 生产环境 Worker 与前端不同源时设置为 Worker 地址，例如 `https://look-understand-api.<subdomain>.workers.dev` |
| `VITE_DEV_API_TARGET` | `http://127.0.0.1:8787` | 开发 / 预览服务器 `/api` 代理目标 |

## 部署到 Cloudflare

> 当前线上站点：<https://look-understand.pages.dev>。请按以下步骤部署到自己的 Cloudflare 账号（部署完成后 Wrangler 会输出 API Worker 地址）。

### 1. Worker 后端

```bash
npx wrangler login
# worker/wrangler.toml 的 ALLOWED_ORIGINS 已包含 https://look-understand.pages.dev 与本地开发地址；
# 若使用自定义 Pages 域名，把正式域名加入 ALLOWED_ORIGINS 后再部署。
npm run deploy:worker
```

不需要 `wrangler secret put GEMINI_API_KEY`：Worker 不保存任何 AI 密钥。部署完成后 Wrangler 会输出 Worker 地址（如 `https://look-understand-api.<subdomain>.workers.dev`）。`npm run build` 中的 `wrangler deploy --dry-run` 可在部署前校验打包与绑定。

### 2. 前端（Cloudflare Pages，直接上传构建产物）

```powershell
# 把已部署的 Worker 地址写入前端构建（前端与 Worker 不同源时必须设置）
$env:VITE_API_BASE_URL = "https://look-understand-api.<subdomain>.workers.dev"
npm run build -w frontend
# 仅首次需要创建项目（Wrangler 4.177+ 在 workspace 根目录需加 --force 以直接创建 Pages 项目）
npx wrangler pages project create look-understand --production-branch=main --force
npx wrangler pages deploy frontend/dist --project-name=look-understand --branch=main
```

也可以让 Pages 连接 Git 仓库自动构建：构建命令 `npm run build -w frontend`、输出目录 `frontend/dist`、根目录为仓库根目录，并设置构建环境变量 `VITE_API_BASE_URL`。修改 `VITE_API_BASE_URL` 或 `ALLOWED_ORIGINS` 后需要重新构建并部署前端、重新部署 Worker。

### 3. 用户首次使用

打开部署后的站点 →「设置」→「AI 密钥」→ 粘贴自己的 Gemini API Key（[aistudio.google.com/apikey](https://aistudio.google.com/apikey)）→ 点击「测试密钥」确认可用 →「保存」。之后「翻译」页即可正常识别与追问。

> 如果密钥以 `AQ.` 开头（Google AI Studio 新格式）：请打开密钥详情，用「复制密钥」复制完整内容（常见约 53 个字符，有时更长），不要复制列表里带 `*` 的遮盖显示；`AIza…` 旧格式密钥也继续支持。

### 4. 安装为 PWA

- **iOS Safari**：打开站点 → 分享 → 「添加到主屏幕」。
- **Android Chrome**：打开站点 → 菜单 → 「安装应用」或「添加到主屏幕」。

## API 概览

所有响应均为 JSON，并带 `Cache-Control: no-store`、`X-Request-Id`。

需要密钥的接口必须携带请求头 `x-gemini-api-key: <用户的 Gemini API Key>`；密钥不放进请求体或 URL。缺少密钥返回 `API_KEY_REQUIRED`（401），格式不符合 20–200 位 `[A-Za-z0-9_.-]`（兼容旧版 `AIza…` 与新版 `AQ.…` 密钥）返回 `API_KEY_INVALID`（401）——这两种情况都不消耗客户端限流额度。

| 方法与路径 | 说明 |
| --- | --- |
| `POST /api/analyze` | 请求头 `x-gemini-api-key`；请求体 `{ images: dataUrl[], context: UserContext }`（1–4 张，按顺序；兼容旧版单图字段 `image`），返回 `AnalysisResult`（含 `bottomLine`、`keyPoints`、`staffCard` 等） |
| `POST /api/followup` | 请求头 `x-gemini-api-key`；请求体 `{ images: dataUrl[], previousResult, question, context }`（兼容旧版 `image`），返回 `FollowupResult` |
| `POST /api/staff-message` | 请求头 `x-gemini-api-key`；请求体 `{ previousResult, message, context }`（`message` 为中文短句，不发送图片），返回 `StaffMessageResult { languageCode, languageName, localText }` |
| `GET /api/verify-key` | 请求头 `x-gemini-api-key`；用 Gemini `GET /v1beta/models/{model}` 轻量校验密钥（不发送图片），返回 `{ valid: true }` |
| `GET /api/health` | `{ status, time }`（不泄露密钥或上游细节） |
| `GET /api/config` | 前端公开配置（应用名、版本、单图大小/图片数量/长度上限、图片策略、AI 披露文案） |

成功：`{ "ok": true, "data": ..., "meta"?: { requestId } }`；失败：`{ "ok": false, "error": { code, message, retryAfterSeconds? } }`，`message` 始终是简体中文；英文界面下前端按错误码/提示类型把文案与操作提示本地化为英文（配额/限流/繁忙等也按服务端中文文案分类后映射）。

错误码：`API_KEY_REQUIRED`(401)、`API_KEY_INVALID`(401)、`INVALID_REQUEST`(400)、`INVALID_IMAGE`(400)、`IMAGE_TOO_LARGE`(413)、`PAYLOAD_TOO_LARGE`(413)、`IMAGE_UNCLEAR`(422)、`AI_BLOCKED`(422)、`RATE_LIMITED`(429)、`QUOTA_EXCEEDED`(429)、`AI_UNAVAILABLE`(502)、`AI_TIMEOUT`(504)、`AI_INVALID_RESPONSE`(502)、`NOT_FOUND`(404)、`INTERNAL`(500)。前端还会在本地产生 `API_KEY_REQUIRED` / `API_KEY_INVALID`（无密钥或格式错误时不发请求），以及 `NETWORK_ERROR`、`TIMEOUT`、`ABORTED`、`BAD_RESPONSE`。Gemini 返回 429 时，主模型失败后会自动按顺序尝试 `GEMINI_FALLBACK_MODELS` 中的备用模型（每个模型 1 次）；若仍失败，`QUOTA_EXCEEDED` 会根据上游 `quotaId` 区分「今日额度已用完」与「请求频率已达上限」，并从 `Retry-After` 或 `RetryInfo.retryDelay` 读取等待时间。模型超时也按分片处理：主模型若在自身时间片（分析 65 秒 / 追问 40 秒）内未返回，会中止该模型并尝试备用模型；响应体读取也受时间片约束。全部模型均失败或总预算耗尽时返回 `AI_TIMEOUT`（504）；控制台日志的诊断详情会列出已尝试的模型及各自超时时间。

请求体上限 20 MB；一次分析/追问最多 4 张图片，每张解码后字节数受 `MAX_IMAGE_BYTES` 限制；图片只接受 `image/jpeg`、`image/png`、`image/webp` data URL，并会校验 magics bytes 与解码后的字节数。`AnalysisResult` 新增可选字段 `bottomLine`（一句话结论）、`keyPoints`（关键要点）、`staffCard`（`{ languageCode, languageName, greeting, greetingTranslation, phrases: [{ label, text, translation }] }`，当地语言沟通卡，`greetingTranslation`/`translation` 与 `languageName`/`label` 使用目标语言完整翻译）。多物品照片沿用同一 schema 的合集模式（不新增字段）：Prompt 明确区分单主体与多物品合集，合集时 `detectedObjects` 列出最多 6 个物品、`title` 为带数量的合集标题、`bottomLine`/`summary` 概括整体、`keyPoints` 跨物品分配、`sections` 每个主要物品一节（最多 6 个物品 + 最多 1–2 个共同提示节，总数 2–8）、`warnings` 标注对应物品、`followUpSuggestions` 含物品相关追问、`staffCard` 针对最相关物品或整体关切且不暗示所有物品相同；事实必须归属正确物品，超过 6 个时覆盖 6 个最显眼/清晰物品并说明其余未单独展开；印刷菜单仍按菜单 playbook，多张照片仍按同一主体合并。`TARGET_LANGUAGES` 提供 `zh-CN`（默认）与 `en` 两种可选语言，`/api/config` 下发同一列表；Prompt 要求除原文 `originalText` 与当地语言沟通卡正文外，所有面向用户的字段使用目标语言；英文目标下关键要点长度提示、语言名与标签示例均为英文，未知位置占位为 `Unknown`。`UserContext` 只包含目标语言、国家/地区/城市级位置、设备本地时间与时区、季节偏好与解释风格，**不包含经纬度**。

## 隐私与数据

- **图片**：仅在前端压缩后随请求发送给 Worker，再由 Worker 转发给 Google Gemini 进行生成；Worker 不保存、不写日志、不落盘任何图片或 AI 返回内容。日志只记录路由、requestId、状态、耗时、token 用量、图片字节数等元数据，不记录图片、问题文本、AI 返回内容、精确位置或密钥；错误日志中的敏感片段会脱敏，任何密钥片段都会被替换为 `[redacted]`。
- **密钥（BYOK）**：用户的 Gemini API Key 仅保存在本机浏览器 `localStorage`（`lu.settings.v1`），每次调用在 `x-gemini-api-key` 请求头中随 HTTPS 发送给 Worker，Worker 仅用于该次上游 Gemini 请求（`x-goog-api-key`），不落盘、不写日志、不回显、不进入 Prompt/历史/请求体/URL，也没有任何服务端兜底密钥。注意：设备解锁状态下能访问该浏览器配置的人可以读取 `localStorage` 中的密钥，公用设备请用后点击「清除」；建议使用单独的 Google Cloud 项目并设置配额/预算上限。
- **设置**：保存在 `localStorage` 的 `lu.settings.v1`（含界面与翻译共用的 `targetLanguage`、位置偏好与 AI 密钥），仅本机可见。
- **本地用量计数**：保存在 `localStorage` 的 `lu.usage.v1`，仅含 Pacific Time 日期、本浏览器当日图片分析/追问/沟通卡翻译请求次数、最近一次 429 的类别（daily / rate / unknown）与时间戳；不保存图片、问题、AI 内容或密钥，仅供粗略参考，不代表 Google 实际配额，清除站点数据时一并清除。
- **历史记录**：保存在浏览器 IndexedDB（数据库 `look-understand`，仓库 `history`，最多 30 条），可在设置页二次确认后全部清除；无账号、无云同步。
- **定位**：自动定位默认开启，但只会在用户点击「获取当前位置」或浏览器权限已经是 `granted` 且自动定位开启时读取位置；浏览器坐标先四舍五入到 2 位小数（约 1 km）用于反向地理编码（BigDataCloud），保存的只有国家/地区/城市文本，不保存坐标，也**不会把坐标发送给 Gemini**。
- **安全提示**：Prompt 要求模型对医疗、用药、安全标识、法律、动植物（有毒/可食用）等场景谨慎表达并保留不确定性；结果页与设置页均有 AI 内容可能出错的免责声明。

## 测试与验证

```bash
npm run check   # typecheck + test + build
```

- **Worker**：8 个测试文件、144 个测试，覆盖请求校验（含 1–4 张多图、旧版单图兼容、图片数量上限）、图片校验、Prompt（含结论先行字段、多图提示、沟通卡与自定义翻译、英文目标语言与 `Unknown` 位置占位、多物品合集模式与逐项分节/归属规则、追问保留物品信息）、`/api/config` 的 `zh-CN`/`en` 语言列表、场景 playbook 结构与安全规则、Gemini 适配（结构化输出、多图按顺序发送、结论/要点/沟通卡解析与清洗、文本-only 沟通卡翻译、重试、统一超时预算与按模型时间片、主模型超时后利用剩余预算切换备用模型、404/408/429/5xx/网络失败时多个备用模型按序降级、去重与主模型排除、非可用性错误不继续降级、全链失败详情合并、429 配额分类与 RetryInfo、限流映射、thought 过滤）、上游错误映射与密钥脱敏、密钥格式校验（含旧版 `AIza…` 与新版 `AQ.…` 密钥）、`/api/verify-key`、`/api/staff-message`（日志不记录消息内容/输出/密钥、共享限流）、按请求创建 Provider、BYOK 路由（缺少/非法密钥不消耗限流、任何日志不回显密钥）、客户端限流与各 API 路由。
- **前端**：20 个测试文件、250 个测试，覆盖 i18n（`zh-CN` 默认回退、英文词典与插值、Provider 切换、文档标题/`lang`）、设置（含 API 密钥与字体大小持久化与清洗、`AQ.…` 密钥）、上下文构造（含英文季节与 `Unknown` 位置）、格式化、压缩与缩略图、图片校验、API 客户端（密钥请求头、本地校验、`verifyApiKey`、`translateStaffMessage`）与错误映射（中英文）、地理编码（英文界面请求 `localityLanguage=en`）、TTS 与按语言选择语音（中英文朗读文本）、IndexedDB 历史、本地每日用量计数（太平洋时间午夜重置、损坏数据清洗、仅本地、429 配额提示与成功后清除、英文提示与单复数）、翻译页用量卡片与官方配额链接、共享语言选择器与英文界面、多图预览/继续拍照/相册添加/切换/删除/数量上限、设置页「AI 密钥」卡片（保存/显示隐藏/清除/测试密钥/注意事项）与「字体大小」卡片（预览、持久化）、翻译页与结果页的密钥提示、「前往设置」跳转、结论先行大字结果页与旧历史回退、多图原图展示与追问携带全部图片、给店员看的沟通卡（场景短语切换、每句完整翻译、当地语言语音朗读、自定义消息翻译、错误重试、Escape 关闭、英文界面文案）、追问超时与分析的差异化提示、低置信度重新拍摄提示与结果页字号切换，以及 `App` 的完整交互流程（保存密钥 → 上传 → 预览 → 分析 → 结果 → 追问 → 历史 → 清除）与单一语言设置同时驱动界面和请求 `context.targetLanguage`。
- **构建**：`npm run build` 已通过；生成的 `sw.js` 含 `navigateFallbackDenylist: [/^\/api\//]`，无 `runtimeCaching`，`manifest.webmanifest` / 图标齐全。

开发时还使用 **真实 Chrome（headless，390×844 移动视口）+ `wrangler dev` + 本地 mock Gemini 服务** 做过端到端冒烟：无密钥时被前端拦截并引导到设置、保存测试密钥后上传真实 JPEG → 高清模式压缩 → `/api/analyze`（`x-gemini-api-key` 仅出现在请求头）→ 结果页渲染 → 推荐追问 → `/api/followup` → 历史写入 IndexedDB → 关闭并刷新后恢复 → Service Worker 激活并预缓存应用外壳；控制台无错误。同时验证了缺少密钥返回 401 `API_KEY_REQUIRED`、格式错误返回 401 `API_KEY_INVALID`、`/api/verify-key` 返回 `{ valid: true }`、CORS 预检允许 `x-gemini-api-key`、超过客户端每分钟限额返回 429 与 `retryAfterSeconds`，以及 Worker 日志中不出现密钥。

**未验证项**：由于开发环境没有可用的 Gemini API Key，未对真实的 Google Gemini 接口发起在线请求；上线后请在「设置 → AI 密钥」填入真实 Key 并点击「测试密钥」，再用一次识别确认模型名称（`GEMINI_MODEL`）在账号下可用。英文界面与 `targetLanguage=en` 的请求链路已用线上构建、真实 Chrome 390×844 和伪造密钥（触发 Worker 的 `API_KEY_INVALID` 英文错误页）验证；真实 Gemini 的英文输出质量待在真实密钥下实测。默认思考强度为 `medium`（用户在真实使用中对比 `low` 与 `medium` 后更偏好 `medium` 的回答质量；如遇到超时或延迟可改回 `low`）。多物品合集模式的 Prompt 已由单测覆盖，但真实 Gemini 对多物品照片的合集输出效果仍需用真实密钥实测确认。

## 已知限制

- 限流窗口（每分钟）保存在 Worker isolate 内存中，多 isolate、重启或重新部署后会重置；它只是防止误用/滥用的轻量保护，AI 调用额度由用户自己的 Gemini 密钥承担。
- 未设置密钥时应用可打开、可修改设置，但翻译页会提示先设置密钥，无法分析；密钥无效时错误页提供「前往设置」入口。
- 密钥保存在浏览器 `localStorage`，设备解锁状态下可被能访问该浏览器配置的人读取，也没有跨设备同步；清除站点数据会同时清除密钥、设置与历史记录。请使用带配额/预算上限的专用 Google Cloud 项目密钥，不要设置网站引用来源或 IP 限制（请求由 Worker 转发）。
- 压缩依赖浏览器的 `createImageBitmap` / `canvas`；前端接受常见图片格式（JPG/PNG/WebP/AVIF/HEIC/GIF）并统一转为 JPEG 后上传，Worker 只接受 JPEG/PNG/WebP 的 data URL。
- 无账号与跨设备同步。
- 相机与定位在非安全上下文（非 HTTPS、非 localhost）下不可用；语音朗读取决于设备是否提供中文语音，未检测到时会显示提示。
- PWA 依赖 HTTPS 部署（密钥传输同样需要 HTTPS）；`start_url` 与作用域均为站点根路径 `/`。

