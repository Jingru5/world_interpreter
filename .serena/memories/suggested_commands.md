# Suggested commands

所有命令在项目根目录 `C:\path\to\world_interpreter` 执行，PowerShell 前缀：
`$env:Path = "C:\path\to\node22;" + $env:Path; [Console]::OutputEncoding = [System.Text.Encoding]::UTF8;`

## 根脚本（package.json）
- `npm run dev`：concurrently 启动 worker(8787) + frontend(5173)
- `npm run dev:worker` / `npm run dev:frontend`：单独启动
- `npm run typecheck`：shared → worker → frontend 依次 `tsc --noEmit`
- `npm run test`：worker（8 文件/97 测）→ frontend（17 文件/191 测）
- `npm run build`：前端 `tsc + vite build`（生成 dist/sw.js + manifest）→ worker `wrangler deploy --dry-run --outdir dist`
- `npm run check`：typecheck + test + build（全量验证，约 1–2 分钟）
- `npm run deploy:worker`：`wrangler deploy`
- 子包：`npm run icons -w frontend`（重新生成图标）、`npm run preview -w frontend`（4173，需先 build）、`npm run test:watch -w worker|frontend`。

## 本地联调
- Worker 现在无需 `.dev.vars` 或任何 API 密钥即可启动（BYOK）；`worker/.dev.vars` 仅用于可选覆盖（`.dev.vars.example` 列出 `GEMINI_MODEL`、`GEMINI_THINKING_LEVEL`、`GEMINI_API_BASE_URL`、`ALLOWED_ORIGINS`）。用户密钥在应用「设置 → AI 密钥」填写（测试用 key 需为 20–200 位 `[A-Za-z0-9_-]`）。
- `wrangler dev` 实际运行命令：`Set-Location worker; node ..\node_modules\wrangler\bin\wrangler.js dev --port 8787 --ip 127.0.0.1 --show-interactive-dev-session=false --var GEMINI_API_BASE_URL:http://127.0.0.1:8799`（后台运行后记得清理 node + workerd；可用 `Get-NetTCPConnection -State Listen -LocalPort 8787` 找 workerd 子进程，并清理所有 workerd）。Wrangler 输出 "USE cf" 横幅和 NativeCommandError 是正常噪声；可设 `WRANGLER_HIDE_BANNER=true`、`WRANGLER_SEND_METRICS=false`。
- 前端 preview：`Set-Location frontend; node ../node_modules/vite/bin/vite.js preview --port 4173 --strictPort --host localhost`；dev/preview 的 `/api` 代理到 `http://127.0.0.1:8787`（`VITE_DEV_API_TARGET` 可覆盖）。
- 本地 mock Gemini：`node %TEMP%\opencode\lu-mock-gemini.mjs`（端口 8799；`MOCK_EXPECTED_KEY` 默认 `AIzaSySmokeTestKey_0123456789abcd`；处理 POST `/v1beta/models/*:generateContent`（返回带 `thought:true` part 的 JSON）与 GET `/v1beta/models/{model}`（校验 `x-goog-api-key`，不匹配返回 400 API_KEY_INVALID）；日志只打印 `keyOk`/`viaQuery`）。用 `GEMINI_API_BASE_URL` 指向它做端到端冒烟；API 冒烟脚本 `%TEMP%\opencode\lu-api-smoke.mjs`。
- 真实浏览器冒烟：系统 Chrome 在 `%LOCALAPPDATA%\Google\Chrome\Application\chrome.exe`，fresh `--user-data-dir` + `--headless=new --remote-debugging-port=9222` + Node 22 原生 WebSocket + CDP `DOM.setFileInputFiles` 上传真实 JPEG；`%TEMP%\opencode\lu-browser-smoke.mjs` 覆盖 BYOK（横幅→设置→测试/保存密钥→字体大小→翻译→结果页 xlarge 计算字号→追问→刷新恢复→SW），测试图片 `%TEMP%\lu-smoke-photo.jpg`，截图 `%TEMP%\lu-smoke\`。
- 冒烟注意：客户端限流按 IP 计（8 RPM，analyze/followup/verify-key 共用）；API 冒烟会把额度用满，浏览器冒烟前需重启 `wrangler dev`（内存窗口清零）。React 受控输入用原生 value setter + `input` 事件设置。
- 检查日志泄漏：在 worker/mock 日志中 `Select-String -SimpleMatch <测试 key>` 必须为 False（日志只出现 `keyOk=true`）。

## Git / 部署（环境相关）
- 本机 `gh` 未安装；GitHub 凭据存于 Windows 凭据管理器（`git credential fill` 返回 username `Personal Access Token` + 可用密码）；可通过 GitHub REST API `POST /user/repos` 建仓并 `git push`。
- Wrangler 已登录（OAuth，账号 `<cloudflare-account-id>`，邮箱 <email>；含 workers/pages write 权限）；现有 Pages 项目 `<other-pages-project>`、`<other-pages-project>`。
