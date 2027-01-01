# Tech stack

- 运行时：Node **22.23.1** + npm 10.9.8，位于 `C:\path\to\node22`；默认 PATH 上是 Node 20，每次 shell 调用都要 `$env:Path = "C:\path\to\node22;" + $env:Path`。根 `package.json` engines 为 `>=22.19.0`，`.nvmrc` 为 `22`。平台 Windows / PowerShell；中文输出前设 `[Console]::OutputEncoding = [System.Text.Encoding]::UTF8`。`rtk` 未安装。
- 版本：react 19.3.1、vite 8.4.6、typescript 7.1.2、vite-plugin-pwa 2.0.0、vitest 5.1.2、wrangler 4.177.0、hono 5.0.8、zod 4.6.7、sharp 0.35.6、jsdom 31.3.0、@testing-library/react 16.3.3、user-event 14.6.15、jest-dom 8.0.0、fake-indexeddb 6.2.9、concurrently 10.1.0。
- `shared` 无构建步骤，`exports: "./src/index.ts"`，同时被 worker 与 frontend 以源码方式引用；修改共享类型后两侧 `tsc` 都会检查。
- 前端视觉：暖象牙 `#F5F1E8` + 墨色 `#14171C` + 钴蓝 `#2B4CF2` + 琥珀警告；衬线标题；移动优先，最大宽度 560px。
- 图标：`frontend/scripts/generate-icons.mjs` 用 sharp 从内联 SVG 生成 `public/` 下 PNG 图标；`favicon.svg` 同名。

## 关键依赖关系
- `frontend/src/lib/*` 纯逻辑（settings/context/format/errors/tts/geolocation/history/api/image/*），hooks 在 `src/hooks/`，组件在 `src/components/`，仅 `App.tsx` 与 `TranslatePage.tsx` 持有流程状态。
- worker：`index.ts` 导出 `fetch` → `createApp()`（`app.ts`）；AI 在 `src/ai/`，提示词在 `src/prompts/`，Zod 校验在 `src/schemas/`，限流计数在 `src/usage/`，图片解析在 `src/utils/image.ts`。
