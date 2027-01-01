# Task completion — V1 MVP + BYOK + 字体大小

状态：V1 MVP、BYOK（自带 Gemini 密钥）、结果「字体大小」设置已完成并验证；正在创建 git 仓库、推送代码并部署到 Cloudflare。

## 已验证
- `npm run check`（EXIT 0）：`typecheck`（shared/worker/frontend 全过）；`test` 共 25 文件 / **288 测试**（worker 8 文件 97 测 + frontend 17 文件 191 测）；`build`：frontend `vite build` 生成 dist（manifest.webmanifest、sw.js、workbox、16 条预缓存、无 runtimeCaching、navigateFallbackDenylist 含 /^\/api\//）+ `wrangler deploy --dry-run`（vars 仅 `GEMINI_MODEL`、`GEMINI_THINKING_LEVEL`、`CLIENT_RATE_LIMIT_PER_MINUTE`、`ALLOWED_ORIGINS`，无 KV、无服务端 key）。
- BYOK API 冒烟（真实 `wrangler dev` + 本地 mock Gemini，无服务端 key）：health `{status,time}`、config 无 dailyRequestLimit/providerConfigured、OPTIONS 允许 `x-gemini-api-key`、缺失密钥 401 `API_KEY_REQUIRED`、格式错 401 `API_KEY_INVALID`（均不占额度）、verify-key 错 key 401 / 正确 key 200 `{valid:true}`、analyze/followup 200、每客户端第 9 次/分钟 429 `RATE_LIMITED` 带 `retryAfterSeconds` + `Retry-After`、额度用尽后缺/错 key 仍 401；worker/mock 日志均不含密钥，响应不含密钥。
- BYOK + 字体大小浏览器冒烟（真实 headless Chrome 390×844 CDP 对 `vite preview` 构建产物）：落地页无 key 横幅 + 前往设置 → 设置页 7 卡片（AI 密钥/目标语言/字体大小/位置/上下文偏好/历史记录/关于与隐私）、无横向溢出 → 非法格式本地拒绝不写入 → 测试草稿 key 不保存 → 保存后仅显示末 4 位、输入框保持 password、页面文本不泄露完整 key、显示/隐藏切换 → 选「特大」预览 21px+ 并持久化 `responseFontSize:"xlarge"` → 保存 key 后横幅消失 → 上传真实 JPEG → 预览 → 分析 → 结果页 `data-font-size="xlarge"`、标题 ≥34px、摘要 ≥23px → 推荐追问回答 ≥21.5px、chips ≥18px → 返回历史、SW active 且预缓存 → 刷新后 key/字号/历史保留、重新打开历史仍为 xlarge；控制台无错误、无异常。

## 未验证 / 已知限制
- **未对真实 Gemini API 发起在线请求**（没有真实用户密钥）；首次使用真实 key 时先在设置页点「测试密钥」，再确认 `GEMINI_MODEL=gemini-3.8-flash` 可用（不可用则改 `worker/wrangler.toml` 的 `GEMINI_MODEL`）。
- 客户端限流（8 RPM）在 isolate 内存中，多 isolate/重启会重置；这是 BYOK 下的滥用缓冲，不是额度控制，费用由用户自己的 Gemini 项目承担。
- 未在真实 iOS Safari / Android Chrome 设备上安装 PWA 或测试相机/定位/TTS（仅 jsdom 单测 + 桌面 Chrome headless）。

## 部署记录
- 见下方「Deployment」小节（部署后更新实际 Worker URL、Pages URL、`ALLOWED_ORIGINS`、git remote）。

## 后续可做
- 每次改 `VITE_API_BASE_URL` 或 `ALLOWED_ORIGINS` 后重新构建前端并部署 Pages、重新部署 Worker。
- 文档在根 `README.md`；新增功能后同步更新 `mem:frontend_app` / `mem:worker_backend` / `mem:conventions`。
