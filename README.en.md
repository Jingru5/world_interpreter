# Look & Understand

**English** | [简体中文](README.md)

> See it. Understand it. (看见什么，就理解什么。)

An AI-powered visual translation and scene-interpretation PWA: take or upload a photo and it automatically detects the scene (menus, products, medicine, exhibits, manuals, signs, plants, and more), translates and explains the key information in Simplified Chinese, reads results aloud, and answers follow-up questions grounded in the image.

This repository is the complete V1 MVP implementation: a React + Vite PWA frontend, a Cloudflare Workers backend, a shared types package, and a replaceable Gemini vision provider.

The app uses **BYOK (Bring Your Own Key)**: each user enters a Gemini API Key obtained from [Google AI Studio](https://aistudio.google.com/apikey) under **Settings → AI Key** in their own browser. The key is stored only in the local browser (`localStorage`), sent to the Worker on each request in the `x-gemini-api-key` header, and used by the Worker only for that single Gemini call. **The Worker stores no server-side key and never logs or stores users' keys**, so the deployer bears no AI usage cost.

**Live**: frontend <https://look-understand.pages.dev> · source repository <https://github.com/Jingru5/world_interpreter>.

## Features

- **Translate (default tab)**: tap the viewfinder card **"Align · Capture · Understand"** (对准 · 拍摄 · 理解) to open the rear camera, or upload photos (up to 4; add the back side or next page as needed) → preview with optional **"Text enhance (HD)"** (文字增强（高清）) → compress → analyze → dynamic result page. The viewfinder itself is the capture button (there is no separate duplicate capture button). Up to 3 recent entries are shown.
- **One language for app UI and AI output**: a single setting controls both the app interface language and the AI translation/explanation language (results, follow-up answers, staff-card translations, and UI labels). The default is Simplified Chinese; Simplified Chinese and English are currently available. Switch it from the Translate page header or **Settings → App & translation language**; the choice is stored locally in `lu.settings.v1` under `targetLanguage` and applies immediately without reload. The document title, `<html lang>`, error messages, speech, geolocation labels, and relative times all switch together. `originalText` always stays in its original language.
- **Today's usage notice (local estimate)**: the Translate page shows **"Used N times today in this browser"** (本浏览器今日已使用 N 次), counting only image analyses, follow-ups, and staff-card translations sent from this browser with a valid-format key (reset at Pacific Time midnight), plus the official Google AI Studio quota link and a note that actual quota is authoritative in Google AI Studio. The Gemini API has no endpoint to query remaining quota, so real remaining quota cannot and is not displayed here. If the latest request returned 429, it additionally notes whether daily quota may be exhausted or the rate limit was hit.
- **Automatic scene interpretation**: one multimodal Gemini call automatically classifies the scene into 8 types (restaurant, grocery, medicine, museum, manual, sign, nature, general) with no user-facing category picker. Sections are organized by the matching scene playbook (e.g. ingredients/taste/preparation/price for menus; purpose/how to eat/ingredients/nutrition for grocery items; ingredients/indications/usage/contraindications and verification reminders for medicine; buttons/steps/error codes for manuals), and it automatically generates follow-up suggestions tied to the current image.
- **Conclusion-first large-type result page**: the top of the result shows a **"See conclusion first"** (先看结论) card in large type — a one-sentence `bottomLine` conclusion plus 2–4 `keyPoints` takeaways — followed by read-aloud and staff-card actions. Detailed explanations, original text/translation, detected objects, and a collapsible original-image gallery come below. Older saved results without the new fields fall back to the summary; the font-size setting scales the conclusion card too; low evidence still shows a retake hint and a **"Retake"** (重新拍摄) button. There are no per-scene hardcoded templates.
- **Multi-photo capture / multi-page interpretation**: up to 4 photos per analysis (front/back, ingredient labels, multiple manual pages, multi-page letters/bills), with continue-camera, add-from-album, switch, and remove-photo controls in the preview sheet. All photos are sent to Gemini in order as one subject, and follow-ups include all saved photos; history shows the photo count.
- **Multi-item photos (collection mode)**: when one photo contains several distinct items the user would want to understand individually (e.g., several dishes on a table, several products on a shelf/table, multiple medicine boxes, several exhibits or signs), the model automatically switches to collection mode: `detectedObjects` lists every distinct item (up to 6), `title` is a collection title with the count (e.g., "3 items" / "3 groceries" / "3 dishes"), `bottomLine` summarizes the whole collection and its most important warning, and `sections` gives each item its own section (heading = item name; what it is plus key facts/warnings; up to 6 main items plus at most 1–2 shared caution sections, within 2–8 sections total). Every fact (name, ingredient, dosage, price, warning) stays attributed to the correct item. If more than 6 items are visible, it covers the 6 most prominent/legible and states that the rest are not individually covered. Single-subject photos and printed menus (treated as one document via the menu playbook) keep their existing structure; multiple photos are still combined as different sides/pages of the same subject. This reuses the existing result page, history, and staff-card structure with no data migration; follow-ups keep all item details and answer per item.
- **Staff communication card**: each analysis includes a local-language communication card (in the local language of the user's country/region: a polite greeting plus 2–4 scene-specific phrases such as asking about allergens, recommendations, locations, or how to take a medicine), shown full-screen in large type and read aloud with a matching local-language voice. **Every local-language sentence is followed by its complete target-language translation** (labeled **"中文意思"** in Simplified Chinese, or **"Meaning"** with an English translation in English) so the user knows exactly what they are asking and showing. Users can also type a short message in the current app language (Chinese in the Chinese UI, English in the English UI) and translate it instantly into a large local-language card via `POST /api/staff-message`, keeping the original for reference (counts toward local daily usage, not saved to history).
- **Read aloud**: browser `SpeechSynthesis` (prefers a Chinese or English voice matching the current UI language), with pause / resume / stop; the staff card uses the matching local-language voice.
- **Follow-ups**: suggested questions plus free-form input; shows follow-up history, loading state, error messages localized to the current UI language, and retry. Question length is limited by server-side config; follow-ups reuse all photos from the analysis.
- **Settings**: AI key (password input, show/hide, save, clear, test key, shows only the last 4 characters), app & translation language (shared by the UI and AI translation/explanation; Simplified Chinese by default, English available; also switchable from the Translate header), font size (normal / large / extra large with live preview; changes only the display size of results and follow-up answers for easier reading by older users, never sent to AI), auto-location / manual location (lockable), context preferences (concise / normal / detailed + cultural context, date & time, seasons, local events), history (clear with a second confirmation), about & privacy, service status check.
- **When no key is set**: the Translate page shows a notice with a **"Go to settings"** (前往设置) entry and sends no analysis request. When the key is invalid, it shows an error explanation localized to the current UI language and a **"Go to settings"** entry.
- **Local history**: optionally stored in IndexedDB (up to 30 entries, including the compressed image and thumbnail), kept only in the local browser.
- **PWA**: installable to the iOS Safari home screen and Android Chrome. The Service Worker only precaches the app shell and **never caches `/api` requests**.

## Tech Stack & Layout

| Path | Description |
| --- | --- |
| `shared/` | `@look-understand/shared`: pure TypeScript types, constants, default config (no build step) |
| `worker/` | Cloudflare Worker (Hono + Zod + Wrangler + Vitest): API, Gemini provider (uses the user's key per request), prompts, client rate limiting |
| `frontend/` | React 19 + Vite 8 + TypeScript + vite-plugin-pwa + CSS Modules (Vitest + Testing Library) |

npm workspaces monorepo with no database, no accounts, no cloud image storage, and no server-side key.

## Requirements

- Node.js **≥ 22.19** (`.nvmrc` is `22`; developed and verified on Node 22.23.1 / npm 10.9.8).
- npm ≥ 10.
- A Gemini API Key entered by the user under **Settings → AI Key** ([Google AI Studio](https://aistudio.google.com/apikey), free). Without a key you can still start the frontend and Worker and browse the UI and settings, but analysis requests are blocked by the frontend or rejected by the Worker with `API_KEY_REQUIRED` (401).
- Wrangler is installed as a `worker` dev dependency; no global installation is needed.

## Quick Start

```bash
npm install

# Optional: override local Worker variables (e.g. point to a local mock Gemini).
# Copy worker/.dev.vars.example to worker/.dev.vars, then uncomment and edit.
# Never put any Gemini API Key in .dev.vars, wrangler.toml, or frontend env vars.

npm run dev
```

- Frontend: <http://localhost:5173> (Vite dev server, `/api` proxied to `http://127.0.0.1:8787`)
- Worker: <http://127.0.0.1:8787> (`wrangler dev`)
- Open the app → **Settings** → **AI Key**, paste your Gemini API Key → **Test key** → **Save**, then upload a photo on the **Translate** tab.
- Preview a production build: `npm run build -w frontend && npm run preview -w frontend` (<http://localhost:4173>, also proxies `/api`)

> Camera debugging on a real phone requires HTTPS or localhost. For LAN access, configure an HTTPS tunnel or use the deployed Pages URL. Keys are transmitted over HTTPS; never enter a key on a non-HTTPS public URL.

## Scripts

Run from the repository root:

| Command | Purpose |
| --- | --- |
| `npm run dev` | Start Worker (8787) and frontend (5173) together |
| `npm run dev:worker` / `npm run dev:frontend` | Start backend / frontend separately |
| `npm run typecheck` | Type-check `shared`, `worker`, `frontend` in order |
| `npm run test` | Run Worker (Vitest) then frontend (Vitest + jsdom) tests |
| `npm run build` | Build the frontend (with PWA) and run `wrangler deploy --dry-run` to validate the Worker |
| `npm run check` | `typecheck` + `test` + `build` |
| `npm run deploy:worker` | Deploy the Worker (`wrangler deploy`) |

Sub-package scripts: `npm run icons -w frontend` (regenerate PWA icons, requires `sharp`), `npm run preview -w frontend`, `npm run test:watch -w worker` / `-w frontend`.

## Configuration

### Worker environment variables (`[vars]` in `worker/wrangler.toml`)

| Variable | Default | Description |
| --- | --- | --- |
| `GEMINI_MODEL` | `gemini-3.8-flash` | Primary Gemini model; can be changed as needed (also used for the "Test key" model lookup) |
| `GEMINI_FALLBACK_MODELS` | `gemini-3.6-flash,gemini-3.5-flash-lite,gemini-3.1-flash-lite` | Ordered fallback model list (comma-separated, max 8, deduplicated, entries equal to the primary are ignored): tried once each in order when the primary returns 404/408/429/5xx (e.g. 503 high demand, key quota/rate limit), hits a network failure, or times out within its own time slice while total budget remains. Each model has its own quota (AI Studio free tier: `gemini-3.6-flash` 5 RPM / 250K TPM / 20 RPD, `gemini-3.5-flash-lite` 15 RPM / 250K TPM / 500 RPD, `gemini-3.1-flash-lite` 15 RPM / 250K TPM / 500 RPD; roughly 40 RPM / 1040 RPD combined). Set to empty, `off`, `none`, or `false` to disable. The legacy `GEMINI_FALLBACK_MODEL` still works as a single-model alias when the new variable is unset. Fallback requests still use only the user's key from the request header |
| `GEMINI_THINKING_LEVEL` | `medium` | `minimal` / `low` / `medium` / `high`; the default `medium` gave clearly better answers when low and medium were compared in real use (set `low` if speed matters more); empty, `off`, `none`, or `false` omits `thinkingConfig` |
| `CLIENT_RATE_LIMIT_PER_MINUTE` | `8` | Per-client (hashed CF connecting IP) requests per minute shared by `/api/analyze`, `/api/followup`, and `/api/verify-key`; missing or invalid keys are not counted |
| `ALLOWED_ORIGINS` | `http://localhost:5173,http://localhost:4173` | Comma-separated frontend origins allowed for cross-origin calls (`*` allows all); CORS allows the `content-type` and `x-gemini-api-key` headers |
| `MAX_IMAGE_BYTES` (optional) | `3000000` | Maximum decoded image size in bytes (50,000 – 10,000,000) |
| `REQUEST_TIMEOUT_MS` (optional) | `90000` | Total Gemini timeout budget per analyze/follow-up request (3,000 – 110,000), shared by primary retries and all fallback models. Within this budget each model gets a slice: primary analyze up to 65s, primary follow-up up to 40s, and each fallback model up to 25s. A slow primary is cut off early so fallback models can still answer instead of waiting for the total timeout. Must be below the frontend request timeout (130,000) |
| `GEMINI_API_BASE_URL` (optional) | `https://generativelanguage.googleapis.com` | Only for proxies or local mock debugging |

**Keys (BYOK)**: the Worker does not read `GEMINI_API_KEY`, and there are no `DAILY_REQUEST_LIMIT` / `GLOBAL_RATE_LIMIT_PER_MINUTE` / `USAGE_KV` settings. Every `/api/analyze`, `/api/followup`, and `/api/verify-key` request must carry the user's own Gemini API Key in the `x-gemini-api-key` header (20–200 characters: letters, digits, dots (`.`), underscores, or hyphens; supports both legacy `AIza…` keys and Google AI Studio's new `AQ.…` keys). The Worker validates the format, creates an upstream request using that key per request, and sends it to Gemini in the `x-goog-api-key` header. The key never enters the request body, URL, cookies, logs, error messages, or `UserContext`. When upstream returns 401/403 or an invalid-key response, the Worker maps it uniformly to `API_KEY_INVALID` (401) and strips any key fragments.

**Notes on user keys** (the Settings page shows the same notes):

- The key is stored in browser `localStorage` (`lu.settings.v1`) and is visible only on this device. While the device is unlocked, anyone who can access this browser profile can read it; use **Clear** after using public/shared devices.
- Consider creating a dedicated Google Cloud project for the key with quota or budget caps to avoid unexpected charges from misuse.
- Do not set HTTP referrer or IP address restrictions on this key: requests are forwarded by the Worker server, so browser-side restrictions will make the key unusable.

### Frontend build-time environment variables

| Variable | Default | Description |
| --- | --- | --- |
| `VITE_API_BASE_URL` | empty (same-origin `/api`) | Set to the Worker URL in production when the Worker and frontend are on different origins, e.g. `https://look-understand-api.<subdomain>.workers.dev` |
| `VITE_DEV_API_TARGET` | `http://127.0.0.1:8787` | `/api` proxy target for the dev / preview server |

## Deploying to Cloudflare

> Current live site: <https://look-understand.pages.dev>. Follow these steps to deploy to your own Cloudflare account (Wrangler prints the API Worker URL after deployment).

### 1. Worker backend

```bash
npx wrangler login
# worker/wrangler.toml ALLOWED_ORIGINS already includes https://look-understand.pages.dev and local dev origins;
# if you use a custom Pages domain, add the production domain to ALLOWED_ORIGINS before deploying.
npm run deploy:worker
```

No `wrangler secret put GEMINI_API_KEY` is needed: the Worker stores no AI key. After deployment Wrangler prints the Worker URL (e.g. `https://look-understand-api.<subdomain>.workers.dev`). The `wrangler deploy --dry-run` step in `npm run build` validates the bundle and bindings before deployment.

### 2. Frontend (Cloudflare Pages, direct upload)

```powershell
# Bake the deployed Worker URL into the frontend build (required when frontend and Worker are on different origins)
$env:VITE_API_BASE_URL = "https://look-understand-api.<subdomain>.workers.dev"
npm run build -w frontend
# First time only: create the Pages project (Wrangler 4.177+ in a workspace root needs --force to create directly)
npx wrangler pages project create look-understand --production-branch=main --force
npx wrangler pages deploy frontend/dist --project-name=look-understand --branch=main
```

You can also connect Pages to the Git repository for automatic builds: build command `npm run build -w frontend`, output directory `frontend/dist`, root directory as the repository root, with the `VITE_API_BASE_URL` build environment variable set. After changing `VITE_API_BASE_URL` or `ALLOWED_ORIGINS`, rebuild and redeploy the frontend and redeploy the Worker.

### 3. First use

Open the deployed site → **Settings** → **AI Key** → paste your Gemini API Key ([aistudio.google.com/apikey](https://aistudio.google.com/apikey)) → click **Test key** to confirm it works → **Save**. The **Translate** tab can then analyze images and answer follow-ups.

> If the key starts with `AQ.` (Google AI Studio's new format): open the key details and use "Copy key" to copy the complete value (typically around 53 characters, sometimes longer). Do not copy the masked list entry containing `*`. Legacy `AIza…` keys remain supported.

### 4. Install as a PWA

- **iOS Safari**: open the site → Share → **Add to Home Screen**.
- **Android Chrome**: open the site → menu → **Install app** or **Add to Home Screen**.

## API Overview

All responses are JSON with `Cache-Control: no-store` and `X-Request-Id`.

Endpoints requiring a key must include the header `x-gemini-api-key: <user's Gemini API Key>`; the key is never placed in the request body or URL. A missing key returns `API_KEY_REQUIRED` (401); a key that does not match 20–200 characters of `[A-Za-z0-9_.-]` (legacy `AIza…` and new `AQ.…` keys are both supported) returns `API_KEY_INVALID` (401). Neither case consumes client rate-limit quota.

| Method & path | Description |
| --- | --- |
| `POST /api/analyze` | Header `x-gemini-api-key`; body `{ images: dataUrl[], context: UserContext }` (1–4 images in order; legacy single `image` field still accepted); returns `AnalysisResult` (including `bottomLine`, `keyPoints`, `staffCard`, etc.) |
| `POST /api/followup` | Header `x-gemini-api-key`; body `{ images: dataUrl[], previousResult, question, context }` (legacy `image` still accepted); returns `FollowupResult` |
| `POST /api/staff-message` | Header `x-gemini-api-key`; body `{ previousResult, message, context }` (`message` is a short Chinese sentence; no image sent); returns `StaffMessageResult { languageCode, languageName, localText }` |
| `GET /api/verify-key` | Header `x-gemini-api-key`; lightweight key check with Gemini `GET /v1beta/models/{model}` (no image sent); returns `{ valid: true }` |
| `GET /api/health` | `{ status, time }` (no keys or upstream details leaked) |
| `GET /api/config` | Public frontend config (app name, version, per-image size/image-count/length limits, image policy, AI disclosure text) |

Success: `{ "ok": true, "data": ..., "meta"?: { requestId } }`; failure: `{ "ok": false, "error": { code, message, retryAfterSeconds? } }`; `message` is always Simplified Chinese. In the English UI, the frontend localizes messages and hints into English by error code / hint type (quota, rate-limit, and busy conditions are classified from the server's Chinese message and mapped locally).

Error codes: `API_KEY_REQUIRED` (401), `API_KEY_INVALID` (401), `INVALID_REQUEST` (400), `INVALID_IMAGE` (400), `IMAGE_TOO_LARGE` (413), `PAYLOAD_TOO_LARGE` (413), `IMAGE_UNCLEAR` (422), `AI_BLOCKED` (422), `RATE_LIMITED` (429), `QUOTA_EXCEEDED` (429), `AI_UNAVAILABLE` (502), `AI_TIMEOUT` (504), `AI_INVALID_RESPONSE` (502), `NOT_FOUND` (404), `INTERNAL` (500). The frontend also produces `API_KEY_REQUIRED` / `API_KEY_INVALID` locally (no request is sent when the key is missing or malformed), plus `NETWORK_ERROR`, `TIMEOUT`, `ABORTED`, and `BAD_RESPONSE`. When Gemini returns 429, after the primary model fails the Worker automatically tries the fallback models in `GEMINI_FALLBACK_MODELS` in order (once each). If those still fail, `QUOTA_EXCEEDED` uses the upstream `quotaId` to distinguish "today's quota is used up" from "rate limit reached" and reads the wait time from `Retry-After` or `RetryInfo.retryDelay`. Model timeouts are also handled in slices: if the primary model does not return within its own slice (65s for analyze / 40s for follow-up), it is aborted and the fallback models are tried; reading the response body is also bounded by the slice. If every model fails or the total budget is exhausted, the Worker returns `AI_TIMEOUT` (504); console log diagnostics list every attempted model and its timeout duration.

Request body limit is 20 MB; one analysis/follow-up accepts up to 4 images, each decoded image bounded by `MAX_IMAGE_BYTES`; images accept only `image/jpeg`, `image/png`, and `image/webp` data URLs, with magic-byte and decoded-size validation. `AnalysisResult` adds optional `bottomLine` (one-sentence conclusion), `keyPoints` (key takeaways), and `staffCard` (`{ languageCode, languageName, greeting, greetingTranslation, phrases: [{ label, text, translation }] }`, the local-language communication card whose `greetingTranslation`/`translation`, `languageName`, and `label` are full translations in the target language). Multi-item photos reuse the same schema in collection mode (no new fields): the prompts distinguish single-subject photos from true multi-item collections — in collection mode `detectedObjects` lists up to 6 items, `title` is a collection title with the count, `bottomLine`/`summary` cover the whole collection, `keyPoints` spread takeaways across items, `sections` gives each main item its own section (up to 6 items plus at most 1–2 shared caution sections, 2–8 total), `warnings` name the affected item, `followUpSuggestions` include item-specific/cross-item questions, and `staffCard` targets the most relevant item or the collection concern without implying all items are identical; facts must stay attributed to the right item, and if more than 6 items are visible it covers the 6 most prominent/legible and states the rest are not individually covered. Printed menus keep the menu playbook and multiple photos are still combined as one subject. `TARGET_LANGUAGES` offers `zh-CN` (default) and `en`, and `/api/config` serves the same list. The prompts require all user-facing fields to be written in the target language except `originalText` and the local-language staff-card text; for English targets, the key-point length guidance, language names, and label examples are English, and the unknown-location placeholder is `Unknown`. `UserContext` contains only the target language, country/region/city-level location, device local time and timezone, seasonal preferences, and explanation style, and **never contains latitude/longitude**.

## Privacy & Data

- **Images**: compressed on the frontend and sent with the request to the Worker, which forwards them to Google Gemini for generation. The Worker does not store, log, or persist any images or AI output. Logs record only metadata such as route, requestId, status, duration, token usage, and image byte count; never images, question text, AI output, precise location, or keys. Sensitive fragments in error logs are redacted, and any key fragment is replaced with `[redacted]`.
- **Keys (BYOK)**: the user's Gemini API Key is stored only in the local browser's `localStorage` (`lu.settings.v1`), sent over HTTPS to the Worker in the `x-gemini-api-key` header on each call, and used by the Worker only for that single upstream Gemini request (`x-goog-api-key`). It is never persisted, logged, echoed, or included in prompts, history, request bodies, or URLs, and there is no server-side fallback key. Note: while the device is unlocked, anyone who can access this browser profile can read the key from `localStorage`; use **Clear** after using shared devices, and prefer a dedicated Google Cloud project with quota/budget caps.
- **Settings**: stored in `localStorage` under `lu.settings.v1` (the shared `targetLanguage` for app UI and AI output, location preferences, and AI key), visible only on this device.
- **Local usage counter**: stored in `localStorage` under `lu.usage.v1`; contains only the Pacific Time date, the number of analysis/follow-up/staff-card translation requests sent from this browser today, and the category (daily / rate / unknown) and timestamp of the latest 429. It stores no images, questions, AI content, or keys, is only a rough local reference rather than actual Google quota, and is cleared along with site data.
- **History**: stored in browser IndexedDB (database `look-understand`, store `history`, up to 30 entries); can be fully cleared on the Settings page after a second confirmation. No accounts and no cloud sync.
- **Location**: auto-location is enabled by default, but location is read only when the user taps **Get current location** or browser permission is already `granted` and auto-location is on. Browser coordinates are rounded to 2 decimal places (about 1 km) for reverse geocoding (BigDataCloud); only country/region/city text is stored, never coordinates, and **coordinates are never sent to Gemini**.
- **Safety notes**: the prompts instruct the model to be cautious and preserve uncertainty for medical, medication, safety-sign, legal, and plant/animal (toxic/edible) scenarios; both the result page and Settings page include disclaimers that AI content may be wrong.

## Testing & Verification

```bash
npm run check   # typecheck + test + build
```

- **Worker**: 8 test files, 144 tests, covering request validation (including 1–4 multi-image arrays, legacy single-image compatibility, and image count limits), image validation, prompts (conclusion-first fields, multi-photo instructions, staff card and custom translation, English target language and `Unknown` location placeholder, multi-item collection mode with per-item sections/attribution rules, follow-ups keeping item details), the `zh-CN`/`en` language list from `/api/config`, scene playbook structure and safety rules, Gemini adapter (structured output, ordered multi-image requests, conclusion/key points/staff card parsing and sanitization, text-only staff-message translation, retries, unified timeout budget and per-model time slices, switching to fallback models with remaining budget after a primary timeout, ordered multi-model fallback on 404/408/429/5xx/network failures, deduplication and primary exclusion, stopping after non-availability errors, aggregating whole-chain diagnostics, 429 quota classification and RetryInfo, rate-limit mapping, thought filtering), upstream error mapping and key redaction, key format validation (including legacy `AIza…` and new `AQ.…` keys), `/api/verify-key`, `/api/staff-message` (logs never record the message, output, or key; shares rate limit), per-request provider creation, BYOK routes (missing/invalid keys do not consume rate limit and no log echoes keys), client rate limiting, and all API routes.
- **Frontend**: 20 test files, 250 tests, covering i18n (`zh-CN` default fallback, English dictionary and interpolation, provider switching, document title/`lang`), settings (including API key and font-size persistence/sanitization and `AQ.…` keys), context construction (including English seasons and the `Unknown` location), formatting, compression and thumbnails, image validation, API client (key header, local validation, `verifyApiKey`, `translateStaffMessage`) and error mapping (Chinese/English), geocoding (`localityLanguage=en` in the English UI), TTS and per-language voice selection (Chinese/English speech text), IndexedDB history, local daily usage counting (Pacific Time midnight reset, corrupted-data cleanup, local-only, 429 quota notice and clearing after success, English notice and singular/plural), the Translate page usage card and official quota link, the shared language selector and English UI, multi-photo preview/continue-camera/add-from-album/switch/remove/limit, the Settings page AI Key card (save/show-hide/clear/test key/notes) and Font size card (preview, persistence), key notices on the Translate and Result views, the **Go to settings** shortcut, the conclusion-first large-type result page with legacy fallback, multi-photo gallery and follow-ups carrying every photo, the staff communication card (scene phrase switching, full translation under each sentence, local-language speech, custom message translation, error retry, Escape close, English UI text), distinct timeout hints for follow-ups vs. analysis, the low-evidence retake hint, font-size switching on the result page, and the full `App` interaction flow (save key → upload → preview → analyze → result → follow-up → history → clear) plus one shared language setting driving both the UI and the request's `context.targetLanguage`.
- **Build**: `npm run build` passes; the generated `sw.js` contains `navigateFallbackDenylist: [/^\/api\//]` with no `runtimeCaching`, and `manifest.webmanifest` / icons are complete.

During development we also ran end-to-end smoke tests with **real Chrome (headless, 390×844 mobile viewport) + `wrangler dev` + a local mock Gemini service**: blocked by the frontend and guided to Settings without a key; after saving a test key, uploaded a real JPEG → HD compression → `/api/analyze` (with `x-gemini-api-key` only in the request header) → result page rendered → suggested follow-up → `/api/followup` → history written to IndexedDB → restored after closing and refreshing → Service Worker activated and precached the app shell; no console errors. Also verified that a missing key returns 401 `API_KEY_REQUIRED`, a malformed key returns 401 `API_KEY_INVALID`, `/api/verify-key` returns `{ valid: true }`, CORS preflight allows `x-gemini-api-key`, exceeding the per-client per-minute limit returns 429 with `retryAfterSeconds`, and Worker logs never contain the key.

**Real-key verification**: the development environment has no usable Gemini API Key, so live Gemini requests were verified by the user with their own key. The user has confirmed in real use that the app works well (conclusion-first results, multi-photo capture, staff card and read-aloud, unified app/translation language), and that multi-item collection mode works as expected. Thinking effort was set to `medium` after the user compared `low` and `medium` in real use (set it back to `low` if timeouts or latency become an issue). For a fresh deployment, still enter a key under **Settings → AI Key**, click **Test key**, and run one analysis to confirm `GEMINI_MODEL` is available on your account. The English UI and the `targetLanguage=en` request path were verified against the live production build with real Chrome at 390×844 using a fake key (triggering the Worker's `API_KEY_INVALID` English error view); real Gemini English output quality is still worth checking when English results matter.

## Known Limitations

- The per-minute rate-limit window lives in Worker isolate memory and resets across isolates, restarts, or redeployments. It is only a lightweight protection against misuse/abuse; AI call quota is billed to the user's own Gemini key.
- Without a key the app opens and settings can be edited, but the Translate tab prompts you to set a key first and cannot analyze. When a key is invalid, the error view offers a **Go to settings** entry.
- Keys are stored in browser `localStorage`, readable by anyone who can access the browser profile while the device is unlocked, with no cross-device sync. Clearing site data clears keys, settings, and history. Use a dedicated Google Cloud project key with quota/budget caps, and do not set HTTP referrer or IP restrictions (requests are forwarded by the Worker).
- Compression relies on browser `createImageBitmap` / `canvas`; the frontend accepts common image formats (JPG/PNG/WebP/AVIF/HEIC/GIF) and converts them to JPEG before upload, while the Worker accepts only JPEG/PNG/WebP data URLs.
- No accounts and no cross-device sync.
- Camera and geolocation require a secure context (HTTPS or localhost); speech playback depends on whether the device provides Chinese voices, and a notice is shown when none is detected.
- PWA requires HTTPS deployment (key transmission also requires HTTPS); `start_url` and scope are both the site root `/`.
