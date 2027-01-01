# Look & Understand — core

AI 视觉翻译与场景解读 PWA（V1 MVP + BYOK 自带密钥 + 结果字号设置 + 结论先行大字结果页 + 最多 4 张多图拍摄 + 给店员看的当地语言沟通卡）。所有 UI 与用户可见错误文案为简体中文（沟通卡正文为当地语言）；产品名 Look & Understand，slogan「看见什么，就理解什么。」。
- npm workspaces 单仓库：`shared/`（`@look-understand/shared` 纯 TS 类型/常量/默认配置）、`worker/`（Cloudflare Worker：Hono + Zod + Wrangler + Vitest）、`frontend/`（React 19 + Vite 8 + TS + vite-plugin-pwa + CSS Modules，Vitest + Testing Library）。
- 只有两个主标签：翻译（默认落地页）与设置；相机/预览/分析/结果为固定定位覆盖层，无路由。
- BYOK（自带 Gemini 密钥）：Worker 不保存任何服务端 AI 密钥，也没有服务端兜底；后端接口：POST /api/analyze（images 1–4）、POST /api/followup（images 1–4）、POST /api/staff-message（中文短句→当地语言）、GET /api/verify-key（以上均要求 `x-gemini-api-key` 请求头）、GET /api/health、GET /api/config。
- 无账号、无数据库、无云端图片存储、无 KV；设置存 localStorage（`lu.settings.v1`，含个人 `apiKey`、`responseFontSize` 等），历史存浏览器 IndexedDB（最多 30 条）。
- 已部署：前端 <https://look-understand.pages.dev>（Cloudflare Pages 项目 `look-understand`）· Worker `look-understand-api`（地址见部署输出，不在仓库中固定记录）· 代码 <https://github.com/Jingru5/world_interpreter>（公开）。

## 记忆地图
- 技术栈与版本：`mem:tech_stack`
- 命令、本地环境与预览方式：`mem:suggested_commands`
- 跨模块不变量与测试约定：`mem:conventions`
- Worker 架构与 API 合同：`mem:worker_backend`
- 前端架构与状态流：`mem:frontend_app`
- 验证状态、未验证项与后续步骤：`mem:task_completion`
