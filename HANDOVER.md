# SayBetter — project handover

Last updated: 31 December 2026. This document has no secret values. Never paste keys, the Redis URL, or `.env.local` into a repo, a file, or a chat.

## 1. Short brief to paste into another AI assistant

```
You are taking over the SayBetter project (an English learning web app: translate text, improve spoken asks into better AI prompts, optional voice and screenshot input, feedback).

Links:
- Public GitHub repo (branch main): https://github.com/jessepinkman519-dev/saybetter
- Handover doc: https://github.com/jessepinkman519-dev/saybetter/blob/main/HANDOVER.md
- Live app and API (Render, free plan, Oregon): https://saybetter-api.onrender.com
- Render dashboard: https://dashboard.render.com/web/srv-dcqrgen40ujc73bsp1pg
- Health check: https://saybetter-api.onrender.com/api/health

Stack: React 19 + Vite + TypeScript frontend in src/, built to dist/ and served by an Express 4 API in server/index.mjs. Shared daily caps and feedback use Render Key Value (Redis) when REDIS_URL is set; SQLite (server/store.mjs) is the local fallback. Tests: none in the repo.

How to run locally: npm install --include=dev --no-audit --no-fund; then npm run dev (API 8787 + Vite 3002) or npm run build && npm start. The local API uses SQLite unless REDIS_URL is set; with REDIS_URL set it exits if Redis is unreachable.

Deployment: Render service saybetter-api (srv-dcqrgen40ujc73bsp1pg). Build: npm install --include=dev --no-audit --no-fund && npm run build. Start: npm start. Env on Render: NODE_ENV=production, API_HOST=0.0.0.0, TRUST_PROXY=1, REDIS_URL=<internal Key Value URL>, MYMEMORY_EMAIL=<set>. Optional not set yet: DEEPL_API_KEY, GOOGLE_TRANSLATE_API_KEY, DEEPL_API_URL, GOOGLE_TRANSLATE_API_URL. Commits made through the GitHub integration did not trigger Render auto-deploy; start a deploy with the Render API: POST https://api.render.com/v1/services/srv-dcqrgen40ujc73bsp1pg/deploys {"clearCache":"clear"} with header Authorization: Bearer $RENDER_API_KEY, then poll GET .../deploys. RENDER_API_KEY is in Freebuff project secrets (never commit or print it).

Translation order in server/index.mjs: DeepL (DEEPL_API_KEY) -> Google Cloud Translation v2 (GOOGLE_TRANSLATE_API_KEY) -> MyMemory (optional MYMEMORY_EMAIL) -> Google no-key fallback. A quota error pauses that provider for 15 minutes. /api/health shows active providers in the "translator" field.

Current status (31 Dec 2026): site and API are live; /api/health returns 200 with storage "redis" and storageOk true; shared daily cap and feedback between servers were verified with Redis. Live translation is blocked because MyMemory and the Google fallback return HTTP 429 to Render's shared IP address; MYMEMORY_EMAIL is set correctly. Keyed providers are coded, tested with a local mock (16/16 passed), and deployed, but no real provider key is added yet.

Next step: add DEEPL_API_KEY (DeepL API Developer free plan, key ends in ":fx") or GOOGLE_TRANSLATE_API_KEY (Google Cloud Translation Basic, billing enabled) in Render -> saybetter-api -> Environment -> Add Environment Variable -> Save Changes. Wait about 1 minute, check /api/health (translator should list the new provider), then send a test POST /api/translate {"text":"Good morning","source":"en","target":"es"}.

Rules: never put secrets in files, commits, commands, or chat replies. Secrets live in Render environment variables (service env) and in Freebuff project secrets (REDIS_URL external URL, RENDER_API_KEY). Do not invent keys or print their values. Render free services sleep after ~15 minutes idle; the first request can take up to a minute.
```

## 2. What the product is

- Tagline: "SayBetter — Say it your way. Ask it better."
- Main features: translate typed text into 38 target languages (src/data/languages.ts); turn a rough spoken English request into a clearer "better ask" (built-in coach, optional AI version through Baseten); optional voice recording and screenshot reading (both need Baseten); thumbs up/down feedback with optional notes; face-to-face mode; recent translations; feedback report script.

## 3. Live services and accounts

| Item | Value |
| --- | --- |
| GitHub repo (public) | https://github.com/jessepinkman519-dev/saybetter (branch `main`) |
| Latest GitHub commit at handover | `5c8c1f478193681eea454032e61ec6b38945a116` (keyed translation providers) |
| GitHub integration account | `github_tram-behoot` (user `jessepinkman519-dev`) |
| Render web service | `saybetter-api`, id `srv-dcqrgen40ujc73bsp1pg`, free plan, Node runtime, Oregon |
| Live URL | https://saybetter-api.onrender.com (serves the built frontend and `/api`) |
| Service dashboard | https://dashboard.render.com/web/srv-dcqrgen40ujc73bsp1pg |
| Render Key Value (Redis) | name `Saybetter-redis.`, id `red-dcpb42nlk1mc739ecifg`, free plan, Oregon, Valkey 8.1.13 |
| Redis access from the web service | Internal connection string, stored only in the service env var `REDIS_URL` |
| Redis access from outside Render | External connection string exists (used by the Freebuff workspace `REDIS_URL`), but Render blocks it with an IP allowlist. At handover the allowlist has only `15.204.103.92/32` ("Freebies workspace", an old Freebuff sandbox IP). |
| Freebuff project secrets | `REDIS_URL` (external Redis URL for workspace scripts) and `RENDER_API_KEY` (Render API key). Freebuff also writes them to `.env.local` and `~/.cache/freebuff-project/secrets.env`. Both are gitignored. |
| Temp IP allowlist entry | If a local server must reach Render Redis, add the current sandbox egress IP (`/32`) to the Key Value allowlist, then remove it after the test. Use the Render dashboard or `PATCH https://api.render.com/v1/key-value/red-dcpb42nlk1mc739ecifg` with body `{"ipAllowList":[{"cidrBlock":"<ip>/32","description":"temp"}]}` and `Authorization: Bearer $RENDER_API_KEY`. |

Known gap: commits pushed through the GitHub integration did NOT start a Render auto-deploy, even though the service shows `autoDeploy: yes` and `autoDeployTrigger: commit`. Trigger deploys through the Render API (see section 6) or reconnect the repo webhook in Render.

## 4. Environment variables

All names are documented with comments in `.env.example`.

| Name | Where | Purpose | State at handover |
| --- | --- | --- | --- |
| `NODE_ENV` | Render service | `production`; sets default host `0.0.0.0`; also makes npm skip devDependencies during build | set |
| `API_HOST` | Render service | `0.0.0.0` so Render can route traffic | set |
| `TRUST_PROXY` | Render service | Number of proxy hops (`1`) so rate limits use the real client IP | set |
| `REDIS_URL` | Render service + Freebuff secret | Shared Redis URL. Service uses the internal URL; workspace uses the external URL | set |
| `MYMEMORY_EMAIL` | Render service | Contact email sent to MyMemory as `de` to raise its free daily limit | set (valid email) |
| `DEEPL_API_KEY` | Render service | DeepL API key. Keys ending in `:fx` use `https://api-free.deepl.com`; other keys use `https://api.deepl.com` | not set |
| `GOOGLE_TRANSLATE_API_KEY` | Render service | API key for Google Cloud Translation Basic (v2) | not set |
| `DEEPL_API_URL` | Render service (optional) | Override the DeepL host (proxy or custom host) | not set |
| `GOOGLE_TRANSLATE_API_URL` | Render service (optional) | Override the Google Cloud Translation host | not set |
| `BASETEN_API_KEY`, `BASETEN_MODEL`, `BASETEN_VISION_MODEL`, `BASETEN_STT_MODEL_ID`, `BASETEN_STT_URL` | Render service (optional) | AI coach, screenshot reading, voice transcription. Default model `zai-org/GLM-5.3` | not set |
| `SAYBETTER_DB_PATH` | Local only | SQLite file path (default `data/saybetter.sqlite`) | not set |
| `API_PORT` | Local only | API port (default `PORT` or 8787) | not set |
| `TRANSLATE_RATE_PER_MINUTE` / `COACH_...` / `TRANSCRIBE_...` / `IMAGE_READ_...` / `FEEDBACK_RATE_PER_MINUTE` | optional | Per-IP per-minute limits in server memory (30 / 10 / 10 / 8 / 20) | defaults |
| `TRANSLATE_DAILY_CHAR_LIMIT`, `COACH_DAILY_LIMIT`, `TRANSCRIBE_DAILY_LIMIT`, `IMAGE_READ_DAILY_LIMIT` | optional | Shared daily caps (20000 chars / 150 / 150 / 60 calls) | defaults |

Freebuff project secret names are case-sensitive. Secrets only reach commands from the user's next message after they save them.

## 5. How it works

### Frontend (`src/`)
- `main.tsx` imports `styles.css`, `styles-views.css`, then `App`.
- `App.tsx` holds the main UI. Components: `FaceToFace`, `FeedbackControl`, `HowItWorks`, `LanguagePicker`, `RecentModal`. Hooks: speech recognition, voice recorder. Lib: `translate.ts` (POST `/api/translate`, 250-entry client cache), `coach.ts`, `history.ts`. Data: `languages.ts` (38 target languages).
- Build output goes to `dist/`; the API serves it and returns `index.html` for non-API routes.

### API (`server/index.mjs`, Express 4, port `API_PORT || PORT || 8787`)
| Method and path | Notes |
| --- | --- |
| `GET /api/health` | `Cache-Control: no-store`. 200 when the store is healthy, else 503. Body: `{ok, storage, storageOk, aiCoach, transcription, imageReading, translator}`. `storage` is `redis` or `sqlite`; `translator` lists active providers joined by ` + `. |
| `POST /api/translate` | Body `{text, target, source='en'}`. Max 6000 chars; language pattern `^[a-z]{2,3}(-[A-Za-z]{2,4})?$`. In-memory cache (400 entries) skips limits. Per-IP 30/min, then shared daily char cap. Returns `{translation, provider, cached}`. Text is split into chunks of at most 440 bytes on sentence and word boundaries; each chunk goes through the provider chain; `provider` joins the names used. |
| `POST /api/coach` | Needs `BASETEN_API_KEY`; otherwise returns `{enhanced:false, reason:'not_configured'}`. Per-IP 10/min and daily `coach_calls`. |
| `POST /api/transcribe` | Raw audio body (max 8 MB) to Baseten STT when configured; per-IP 10/min and daily `transcribe_calls`. |
| `POST /api/read-image` | Raw PNG/JPEG/WebP (max 6 MB) to the Baseten vision model; per-IP 8/min and daily `image_read_calls`. |
| `POST /api/feedback` | `{helpful, note, source, target, category}` saves a vote and returns `{ok, id}`; `{id, note}` updates a note. Per-IP 20/min. |
| Anything else under `/api` | 404 JSON. |
| Non-API paths | Static files from `dist/`, fallback `index.html`. |

### Storage
- `server/store.mjs`: SQLite (`node:sqlite`), tables `daily_usage` and `feedback`. Day is the UTC date (`dailyWindow`).
- `server/redis-store.mjs`: used when `REDIS_URL` is set. Connects with the official `redis` package (`disableOfflineQueue`), startup wait 5 s, then `process.exit(1)` if unreachable. Lua scripts make daily take, feedback add, and feedback note update atomic.
  - Daily keys: `saybetter:daily:<name>:<YYYY-MM-DD>` (names: `translate_chars`, `coach_calls`, `transcribe_calls`, `image_read_calls`), TTL = seconds to midnight UTC + 3600.
  - Feedback: counter `saybetter:{feedback}:seq`, set `saybetter:{feedback}:ids`, hash `saybetter:{feedback}:item:<id>` with fields `created_at`, `helpful`, `note`, `source`, `target`, `category`.
  - `isHealthy()` pings with a 2 s timeout.
- Per-minute limits are in each server's memory and are NOT shared between servers.
- The daily budget is charged before the upstream provider call, so a failed upstream call still counts toward the daily cap.
- `scripts/feedback-report.mjs` prints the feedback summary from Redis when `REDIS_URL` is set, else from SQLite.

### Translation providers (`server/index.mjs`)
Order for each chunk: **DeepL** (if `DEEPL_API_KEY`) -> **Google Cloud Translation** (if `GOOGLE_TRANSLATE_API_KEY`) -> **MyMemory** (unless paused) -> **Google fallback** (unofficial no-key endpoint). Any error falls through to the next provider. A quota error pauses that provider for 15 minutes (`PROVIDER_COOLDOWN_MS`).

- DeepL: `POST {DEEPL_API_URL}/v2/translate`, header `Authorization: DeepL-Auth-Key <key>`, JSON `{text:[chunk], target_lang, source_lang}`. Host defaults to the free host when the key ends in `:fx`, else the paid host. Language mapping: `no -> NB`, `pt-BR -> PT-BR`, `pt-PT -> PT-PT`, `zh-CN -> ZH-HANS`, `zh-TW -> ZH-HANT`; other targets are upper-cased (`en` target -> `EN-US`); source uses the upper-cased base code. HTTP 456 = quota; HTTP 400/403/429/5xx fall through without a long pause.
- Google Cloud Translation (Basic v2): `POST {GOOGLE_TRANSLATE_API_URL}/language/translate/v2?key=<key>`, JSON `{q:[chunk], source, target, format:'text'}`, reads `data.translations[0].translatedText`. HTTP 429 or a body mentioning daily/quota/rate limit = quota.
- MyMemory: `GET https://api.mymemory.translated.net/get?q=...&langpair=<source>|<target>&mt=1[&de=<MYMEMORY_EMAIL>]`. HTTP 429, `quotaFinished`, or the warning text = quota.
- Google fallback: `GET https://translate.googleapis.com/translate_a/single?client=gtx&sl=...&tl=...&dt=t&q=...`.
- Error reply to the client: quota -> 429 (`The translation limit is used up for now. Try again later.` when a keyed provider is configured; otherwise the MyMemory message mentioning `MYMEMORY_EMAIL`), timeout -> 504, anything else -> 502.
- Failures log one line each, for example `[translate] DeepL failed: DeepL returned 456`.

I have not verified the DeepL/Google Cloud code against a real key yet; it passed a local mock test (section 7).

## 6. Deployment workflow

1. Edit files in the workspace. Run `npm install --include=dev --no-audit --no-fund` first if `node_modules` is missing (sandbox resets remove it). Check with `node --check server/index.mjs` and `npm run build`.
2. GitHub in this workspace has NO git push credentials (`git push` fails). Local `git` branch `main` (local HEAD `0c79a0e`) is behind GitHub; treat GitHub as the source of truth. Publish changed files with the GitHub integration tools (`GITHUB_CREATE_OR_UPDATE_FILE_CONTENTS` or `GITHUB_COMMIT_MULTIPLE_FILES`, owner `jessepinkman519-dev`, repo `saybetter`, branch `main`). Keep each file's full content exact; verify with `git hash-object <file>` against the blob SHA returned by GitHub (sizes shown in the response also help).
3. Start a Render deploy (auto-deploy did not fire for integration commits):
   `POST https://api.render.com/v1/services/srv-dcqrgen40ujc73bsp1pg/deploys` with header `Authorization: Bearer $RENDER_API_KEY` and body `{"clearCache":"clear"}`. Poll `GET /api.render.com/v1/services/srv-dcqrgen40ujc73bsp1pg/deploys?limit=2` until the newest deploy for the expected commit is `live` (about 40-60 s). A deploy response may occasionally lack a top-level id; then just list deploys.
4. Verify: `curl -sS https://saybetter-api.onrender.com/api/health` (expect 200, `storage:"redis"`, `storageOk:true`), and check `/` returns the HTML page.
5. `data/render-deploy.mjs` (gitignored) can create/update the service and start a deploy. It prints only IDs. If it stops with "Render did not return a deploy id", the service already exists; check the deploy list and the dashboard.

Render build notes:
- Build command must be `npm install --include=dev --no-audit --no-fund && npm run build`. Without `--include=dev`, `NODE_ENV=production` makes npm skip devDependencies (TypeScript/Vite) and the build fails.
- `package-lock.json` is intentionally NOT on GitHub; Render uses plain `npm install` with semver ranges. Consider committing the lockfile and switching to `npm ci --include=dev` for reproducible builds.
- `SUPER_PROMPT.md` is also not on GitHub.
- Free plan sleeps after about 15 minutes without traffic; the first request after that can take up to a minute. A health check wakes it.
- `render.yaml` in the repo is a Blueprint mirror of the service (build/start commands, env keys; `REDIS_URL` has `sync: false`). The running service was created through the API, so editing `render.yaml` alone does NOT change the live service.

## 7. Verified state (31 December 2026)

| Check | Result |
| --- | --- |
| `GET https://saybetter-api.onrender.com/api/health` | 200, `{"ok":true,"storage":"redis","storageOk":true,"aiCoach":false,"transcription":false,"imageReading":false,"translator":"MyMemory + Google fallback"}` |
| `GET /` | 200 HTML, title "SayBetter — Say it your way. Ask it better." |
| Render service env | `MYMEMORY_EMAIL` present (valid email format), `REDIS_URL`, `TRUST_PROXY`, `API_HOST`, `NODE_ENV`; no translation provider key yet |
| Live deploy | live at commit `5c8c1f4` (deploy `dep-dcqs3lqjnfac738ftc50`) |
| Keyed providers, local mock test | 16/16 passed: DeepL first choice with correct auth header and language codes (`ES`, `PT-BR`, `NB`, `ZH-HANT`); fallback to Google Cloud on DeepL 400/500; fallback to MyMemory when both keyed providers fail; 456/429 quotas pause the provider and skip it on the next call; no-key server still uses "MyMemory + Google fallback" |
| `npm run build` | passed |
| Shared Redis checks (deployed API + local API on the same Render Redis, allowlist opened briefly then restored) | 15/16 passed: both servers added to the same daily key, both blocked with 429 when the key was at the cap, feedback saved on one server was visible, editable, and listed on the other, report script saw it; all test data removed afterwards. One check failed: live translate got HTTP 429 from MyMemory (see below). |
| Free provider behavior from Render | MyMemory answers HTTP 429 to Render's shared egress IP; Google fallback also answers 429. From the Freebuff sandbox (different IP) MyMemory works, with and without the saved email. Logs show `[translate] target=es code=QUOTA message=Translation service returned 429` and `Fallback translator returned 429`. |
| Live translation now | BLOCKED by the free provider limit until a keyed provider key is added or the quota resets (MyMemory resets daily; the shared Render IP may hit the limit again quickly). |

Test cleanup notes: test feedback rows were deleted with `DEL saybetter:{feedback}:item:<id>` and `SREM saybetter:{feedback}:ids <id>` (the seq counter stays advanced, which is harmless). Test daily usage was removed by deleting the daily key. Temp scripts (`data/cross-check.mjs`, `data/mock-provider.mjs`, `data/keyed-translate-check.mjs`) were deleted.

## 8. Open items and next steps

1. **Add a translation key (needed to translate on the live site).** Render -> `saybetter-api` -> Environment -> Add Environment Variable. Use `DEEPL_API_KEY` (DeepL API Developer plan is free with a one-time 1,000,000-character credit; keys end in `:fx`) or `GOOGLE_TRANSLATE_API_KEY` (Google Cloud Translation Basic; needs a Google Cloud project with billing enabled). Save; Render restarts in about 1 minute. Check that `/api/health` `translator` now lists the provider (for example `DeepL + MyMemory + Google fallback`), then test:
   `curl -sS -X POST https://saybetter-api.onrender.com/api/translate -H 'Content-Type: application/json' -d '{"text":"Good morning team","source":"en","target":"es"}'`
   Expect 200 with `provider` naming the keyed provider.
2. **Fix auto-deploy if wanted.** Reconnect the GitHub repo webhook in Render, or keep triggering deploys with the API call in section 6. Verify with a test commit.
3. **Optional:** commit `package-lock.json`, switch build to `npm ci --include=dev`, and run a real-key sanity check for both providers.
4. **Optional features:** set `BASETEN_API_KEY` (and optionally `BASETEN_STT_MODEL_ID` / `BASETEN_VISION_MODEL`) in Render env to turn on the AI coach, voice recording transcription, and screenshot reading. `/api/health` then shows `aiCoach`, `transcription`, `imageReading` as `true`.
5. **Local testing against Render Redis:** the external URL is blocked unless the current client IP is in the Key Value allowlist. Add it temporarily, test, then remove it. Do not leave broad ranges in the allowlist.
6. **Secret hygiene:** the Render API key and Redis URLs are secrets. If one is ever exposed in a chat or commit, rotate it in the Render dashboard and update the Freebuff project secrets / Render service env. Never echo `REDIS_URL`, connection strings, or API keys in output.

## 9. File map

| Path | Role |
| --- | --- |
| `server/index.mjs` | Express API, limits, translation providers, Baseten calls, static serving |
| `server/redis-store.mjs` | Shared Redis store (daily caps, feedback) |
| `server/store.mjs` | SQLite store and UTC daily window |
| `scripts/feedback-report.mjs` | Feedback summary CLI (Redis or SQLite) |
| `src/` | React frontend (see section 5) |
| `render.yaml` | Render Blueprint mirror (build/start/env) |
| `.env.example` | Documented env var list |
| `data/render-deploy.mjs` | Helper script: create/update Render service + trigger deploy (gitignored) |
| `data/render-deploy-state.json` | Saved service id, URL, dashboard link, deploy id (gitignored) |
| `data/` | Local SQLite DB and review screenshots (gitignored) |
| `HANDOVER.md` | This document |

## 10. Useful commands

```bash
# Local setup and checks
npm install --include=dev --no-audit --no-fund
node --check server/index.mjs
npm run build
npm run dev            # API 8787 + Vite 3002 (SQLite store unless REDIS_URL is set)
npm run feedback       # feedback report (uses REDIS_URL when set)

# Live health and translate probe
curl -sS https://saybetter-api.onrender.com/api/health
curl -sS -X POST https://saybetter-api.onrender.com/api/translate \
  -H 'Content-Type: application/json' \
  -d '{"text":"Good morning team","source":"en","target":"es"}'

# Render: list env var names only (never print values)
node -e 'const K=process.env.RENDER_API_KEY;fetch("https://api.render.com/v1/services/srv-dcqrgen40ujc73bsp1pg/env-vars?limit=50",{headers:{Authorization:"Bearer "+K}}).then(r=>r.json()).then(a=>console.log((a.map(e=>e.envVar||e)).map(v=>v.key).join(", ")))'

# Render: trigger a deploy (uses the project secret, never inline the key)
curl -sS -X POST https://api.render.com/v1/services/srv-dcqrgen40ujc73bsp1pg/deploys \
  -H "Authorization: Bearer $RENDER_API_KEY" -H 'Content-Type: application/json' -d '{"clearCache":"clear"}'

# Render: deploy status (newest first)
curl -sS "https://api.render.com/v1/services/srv-dcqrgen40ujc73bsp1pg/deploys?limit=2" \
  -H "Authorization: Bearer $RENDER_API_KEY"
```

## 11. Known quirks and pitfalls

- The server reads all env vars once at startup; any env change needs a restart (saving in Render does this).
- If `REDIS_URL` is set and Redis is unreachable at startup, the API exits with code 1. For local tests without Redis, unset `REDIS_URL` so it uses SQLite (`SAYBETTER_DB_PATH` can point to a temp file).
- Per-minute limits are per server process and per client IP; only daily caps and feedback are shared through Redis.
- `TRUST_PROXY=1` on Render is required for correct client IPs in per-minute limits.
- The daily key is shared by all users; test data must be cleaned up so real users keep their full budget.
- The translation cache (server 400 entries, browser 250) means repeated text is free and does not test the provider path.
- Free-plan Render services sleep after about 15 idle minutes.
- Freebuff's `.env.local` is rewritten from project secrets; do not edit secrets there by hand.
- The sandbox has no git push credentials. Use the GitHub integration tools, or add credentials yourself if you need normal `git push`.
- `data/render-deploy.mjs` uses the internal Key Value URL for the service env var and never prints it; keep it that way if you edit it.
