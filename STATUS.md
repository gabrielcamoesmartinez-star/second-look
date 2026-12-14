# STATUS

Last updated: 2026-12-10 (Stage 2 live; first eval run on draft labels)

## Stage 1 — working path from start to finish · DONE (2026-11-27)

Live: https://second-look-pink.vercel.app (web on Vercel) · worker on Railway (EU West) · Supabase `zxogxazkzumsxpwwqlfx` (eu-west-3).

### "Done when", checked on the deployed environment
- [x] A signed-in user pastes a real public URL on the deployed site, watches the real steps progress, and sees real PageSpeed and SEO results. `gabrielmartinezdev.com`: complete in 19.3s; Performance 96, Accessibility 95 (real Google PageSpeed), search basics 57 (4/7 rules pass), mobile screenshot stored and shown.
- [x] A robots-blocked site produces the right error. `https://second-look-pink.vercel.app/robots-test` (our own robots.txt disallows SecondLookBot on that path) → failed with `blocked_by_robots` and the spec's copy.
- [x] A private IP produces the right error. `http://169.254.169.254` → refused by `create-audit` with "That address isn't a public website." No audit created, no quota used.
- [x] CI runs the unit, integration and RLS tests, and they pass (GitHub Actions green on `119040c`).

### Bugs found by the live run (fixed)
- **`__name is not defined` in the page.** tsx (production) compiles functions with esbuild's keepNames, which injects `__name()` calls. The candidate collector is sent into the browser as source, where that helper doesn't exist. Fixed by sending it inside a scope that defines a no-op `__name`. Regression test `test/tsxCollector.test.ts` runs the collector through tsx itself; it fails on the old code with the production error.
- **Worker image build.** The Node in Playwright 1.65's image has no corepack; pnpm is now installed with npm.

### Open follow-ups (small; not blocking)
- The report shows "0" for some PageSpeed rows that have no value (e.g. accessibility audits). It should show nothing. The design stage replaces this table anyway.
- The h1 evidence can be cut short when the page animates its heading (the screenshot and HTML are taken after load, mid-animation). Consider a short settle wait in Stage 2.
- Railway starts the worker with `pnpm start` rather than the Dockerfile CMD. Check that SIGTERM reaches node through pnpm (graceful-shutdown test on Railway), or set the start command to `node --import tsx src/main.ts`.
- Railway is on the free trial (30 days / $5 credit, 1 GB RAM), so `WORKER_CONCURRENCY=1`. Move to Hobby before the trial ends.
- Magic-link emails land in Gmail spam while the new sending domain warms up.

### What works (verified locally, against real software, not mocks)

| Piece | Evidence |
|---|---|
| Monorepo (pnpm workspaces, TS strict, `noUncheckedIndexedAccess`, no `any`) | `pnpm typecheck` passes for every package, the Edge Function handler and the tests |
| Schema, RLS, quota, job queue (`supabase/migrations/…_init.sql`) | 14 DB tests on real Postgres 16: A can't read B; anon sees nothing; users can't insert or update audits or call service functions; a share token exposes one report without `user_id`; per-user and per-IP quotas (and rollback when the IP limit is hit); `SKIP LOCKED` never double-claims across two connections; heartbeat ownership; stale re-queue; fail after 3 attempts; release on shutdown |
| `create-audit` Edge Function | 9 handler tests: 401 without or with a bad JWT; Zod body validation; URL normalisation; SSRF rejection (IP literals and DNS names that resolve private); salted IP hash from `x-forwarded-for`; quota and IP limit → 429 with the spec's copy; CORS |
| URL normalisation + SSRF IP checks | 76 shared unit tests, including IPv4/IPv6 private ranges, mapped/6to4/NAT64/Teredo, metadata IPs, and DNS rebinding on a second lookup |
| SEO rules (title, description, one h1, lang, LocalBusiness JSON-LD incl. `@graph` and subtypes, phone, address) | Unit tests against good and bad fixture HTML |
| Worker pipeline (fetch → PageSpeed → SEO) with real Chromium | 10 integration tests on local fixture sites: good site complete; bad site's SEO fails and its `169.254.169.254` image is refused; robots disallow → `blocked_by_robots`; slow site → `fetch_timeout`; redirect to metadata IP → `ssrf_blocked`; redirect loop → `too_many_redirects`; PageSpeed down → 3 attempts with `retrying` steps → `partial`, API key scrubbed from the stored error |
| Job runner | 4 tests: concurrency cap of 2; SIGTERM grace then release; abort on lost lock; crash → audit failed + job removed |
| Web app (magic-link login with sent/error/expired states; new-audit form with inline validation, https notice and quota; history with real status and failure reason; live Running page over Realtime with `attempt n of 3`, `aria-live` and screenshot; basic report with PageSpeed and SEO results) | Typechecks and builds. **Not exercised against a real Supabase project yet.** |
| No secrets in the client | CI builds with decoy service-role JWT, Anthropic and Google keys in the env, then scans `dist/`. Verified the scan catches a planted key. |
| Dependency audit | `pnpm audit --prod`: no known vulnerabilities (upgraded Playwright 1.49→1.65.1, Zod 3→4.6.7, React Router 6→7.18.6 to clear advisories) |

### Security bug found and fixed during testing
Chromium does **not** send redirect hops of an intercepted response back through Playwright's `route()`. A page that redirected to `169.254.169.254` was fetched by the browser directly. Fixed in two ways: (1) the worker follows every redirect itself and checks each hop; (2) Chromium starts with a dead proxy, so anything that slips past interception has no network at all. Covered by the redirect-to-metadata-IP and redirect-loop tests.

### Deployed setup
- **Supabase** `second-look` (ref `zxogxazkzumsxpwwqlfx`, eu-west-3). Both migrations applied. Checked live: RLS on all 9 tables, users can't insert audits or call queue functions, Realtime on `audits` and `audit_steps`, private `audit-artifacts` bucket. The security advisor's remaining notes are intentional (service-only tables with no policies; `get_shared_report` is the public share path). Auth Site URL and redirect point at the Vercel site.
- **Magic-link email:** custom SMTP through Resend from `login@mail.gabrielmartinezdev.com` (DNS on Hostinger).
- **`create-audit` Edge Function:** JWT verification on; secrets `IP_HASH_SALT` and `PUBLIC_SITE_URL=https://second-look-pink.vercel.app`. Runs under Deno in production.
- **Worker:** Railway, EU West, Dockerfile builder (settings live in the Railway dashboard; Railway no longer accepts config-as-code for new services). Env: `SUPABASE_URL`, `SUPABASE_SERVICE_ROLE_KEY`, `PAGESPEED_API_KEY`, `PUBLIC_SITE_URL`, `WORKER_CONCURRENCY=1`.
- **Web:** Vercel project `second-look`, root `apps/web`, builds on push to `main`. Env: `SUPABASE_URL`, `SUPABASE_ANON_KEY`, `AUDITS_PER_USER_PER_DAY=3`.

### Still not covered
- The integration tests still use `apps/worker/test/fixtures/psi-synthetic.json`, a hand-built response in the real API shape. Replace it with a recorded real response.
- The E2E suite runs from a developer machine with the service role key; it is not in CI yet.

### Known limits
- Robots.txt returning 5xx or unreachable is treated as **allowed** (RFC 9309 says disallow). This is deliberate for small-business sites and noted in `robots.ts`.
- The 10 MB cap applies to the HTML document. The whole page is capped at 40 MB.
- Sub-resource redirects are followed server-side, so a CSS file that redirects resolves its relative URLs against the original URL. This is cosmetic.
- Phone and address detection are regex heuristics (PT, UK and US formats).
- LocalBusiness subtype matching uses a fixed list of schema.org types. Unknown custom types fail the check.
- Realtime has a 10s polling fallback if the socket drops.
- The landing page is Stage 5. Until then `/` redirects to `/audits`.

### Next step
Stage 2: the 8-check enquiry checklist (rules + AI), Zod-validated model output with the retry path, marker boxes from the browser, scoring, the fix library, the summary, the AI budget guard and caching.

### Needed from Gabriel for Stage 2
1. **Anthropic API key**, plus a monthly **spending limit** set in the Anthropic Console (costs money).
2. **`DAILY_AI_BUDGET_USD`**: the daily cap for AI spend (e.g. $1–2).
3. Later, for evals: hand labels for the 15–20 snapshot sites (the label files will be left for you to fill in).

## Stage 2 — checklist, AI and scoring · IN PROGRESS (live and checked on real sites; evals outstanding)

### What works (tested locally against real Chromium; AI replies are hand-written fakes)
- **Check library** (`packages/shared/src/checks.ts`): the 8 version-1 checks, each with its source (rule / ai / rule+ai) and a one-line reason.
- **Rule checks** decide tap-to-call (browser box inside 0–844px), contact form length, and LocalBusiness JSON-LD. They also supply evidence for reviews (visible review widgets), hours (hours in the text) and booking (first-screen candidates).
- **AI checklist:** one Claude call with the first-screen screenshot, trimmed text, DOM outline and candidate ids. The output is Zod-validated, `evidence_element_id` must be a real candidate id, and coordinates are never read from the model. Invalid output → one retry with the validation error → otherwise the AI checks are `unsure` with confidence 0. Confidence below 0.7 → `unsure`.
- **Marker boxes** always come from the browser's bounding box of the cited element, as a percent of the first screen. Elements below the fold get no marker.
- **Score:** enquiry 40 / local visibility 25 (the 4 local checks plus SEO basics as one more item) / performance 20 / accessibility 15. Missing categories are re-weighted and named in the report. Unsure answers are left out, not counted as fails.
- **Fixes** come from a fixed library (8 checks, 6 SEO rules, slow speed <50, accessibility <80), ranked by impact ÷ effort. The AI never writes fixes.
- **Summary:** a second, small Claude call from the structured results only. Validated: exactly 3 paragraphs, length limits, no bullets, and **every number must appear in the input** (catches invented stats). One retry, then no summary (`summary_invalid`).
- **Budget guard:** if today's `ai_spend` ≥ `DAILY_AI_BUDGET_USD`, there are no AI calls; rule checks still run and the audit is `partial` with the spec's copy. Tokens and cost are recorded on every audit and added to `ai_spend`.
- **24h cache:** the same user + same URL within 24h returns the earlier result (`cached: true`, no quota used). `force: true` re-runs and counts against the quota. (The Re-run button is Stage 3.)
- **Report (plain styling):** overall score, 4 category scores with effective weights, "In plain English", "What the AI saw" (phone frame with numbered markers and a list), ranked fixes, and the checklist table (result, confidence, evidence, source).
- **Evals:** `pnpm eval:snapshot` (captures sites with the real, SSRF-safe capture code), `pnpm eval:labels` (creates **empty** label files), `pnpm eval` (real model → `evals/results.md`: accuracy per check, unsure rate, cost). A manual GitHub Action ("AI eval") runs it.
- Tests: 118 shared · 29 worker integration · 16 DB · 11 function · 5 web · 1 evals.

### Checked on the deployed site (real sites, real Claude, real PageSpeed)
- [x] **Markers line up with real elements on at least 3 real sites** (checked by eye with `?markers=all`):
  - Médis (medis.pt): calendar icon, top right.
  - Abrir Portas (abrirportas.pt/lisboa): the blue "937 440 538" call button; three checks share one box, badge "1–3".
  - Canalizador de Lisboa (canalizadordelisboa.pt): 📞 header icon and the "Ligar" button.
  (The earlier "plumber" site was a SurgeX demo, so it doesn't count.)
- [x] **Spend recorded:** tokens and cost on every audit and in `ai_spend`; about $0.0015–0.002 per audit on Claude Haiku 5.5.
- [x] Summary ("In plain English") produced and validated on real sites (CUF, Santa Madalena, Canalizador, Abrir Portas).

### Bugs found by live runs (fixed, each with a regression test)
- Servers compressed responses despite `Accept-Encoding: identity`, so the browser got gzip bytes → `safeFetch` now decodes gzip/deflate/br within the byte cap.
- Santa Madalena returned HTTP 429 to ~45 of its own files → the worker sends at most 4 requests per host at once and retries 429/503 (honouring Retry-After, ≤3s, 2 retries). The site still refuses ~30 (it limits by rate/IP), so we don't fight it: `audits.capture_refused_count` records same-site 401/403/429/503 refusals, the report shows a note under the screenshot, and the AI is told not to judge blank images.
- The web app fetched a hand-written column list, so the new column was saved but never loaded → the list is now derived from the `AuditRow` schema.
- Several checks citing the same element stacked their badges → one box per element with a combined badge ("1–3").
- The "is something covering it?" check only tested the element's centre and skipped elements whose centre was below the fold, so a reviews widget under a sticky bottom bar counted as on screen → it now samples a grid over the on-screen part. "Covered on the first screen" (`covered`) is now separate from "not on the page" (`visible`), so a covered widget is still found further down. Review widgets with text beat bare icons.
- Earlier: closed-menu links counted as on screen; cookie banners covered the first screen; "no contact form" produced a wrong fix; the summary format failed validation. All fixed.

### Not done yet
- Evals: 17 real Lisbon-area sites that capture cleanly, run against claude-haiku-5-5 on 2026-12-10 (commit 4878c21) → `evals/results.md` ($0.015, 0 invalid outputs). Accuracy vs labels: tap-to-call 100% · booking 100% · one clear CTA 83% (29% unsure) · location 100% · reviews 100% · hours 86%. **The labels are a Claude draft that Gabriel has not reviewed yet**, so these numbers are provisional, not ground truth. `results.md` now lists every site where the run and the label differ, so the review can start there. To finish: review `evals/labels/*.json` (start with that list and the CHECK notes), set `labelled_by` to "Claude draft, checked by Gabriel", and re-run `pnpm eval`.
- Snapshot quality: crosservice, santa-madalena, sao-dente and clinica-dos-eixos answer HTTP 429 to 25–45 of their own CSS/JS files, so their screenshots come out blank or unstyled. Slowing down doesn't help: with `CAPTURE_HOST_CONCURRENCY=2 CAPTURE_THROTTLE_RETRIES=3 CAPTURE_RETRY_MAX_MS=5000`, sao-dente still refused 25 files (with 1/4/8000 the page timed out). So the server blocks automated browsers, and the defaults (4 / 2 / 3000 ms) stay. The live product keeps the honest "server refused N files" note. For the eval, those 4 sites were swapped for eletricistacarlos.pt, piquetereparacoes24horas.pt, clinicaferreiraborges.pt and bichomix.pt (each checked to exist on 2026-12-10), and `pnpm eval:snapshot` now prints a `warn` line for any site that refuses ≥5 of its own files. The new sites need snapshots, then draft labels, then a re-run.
- Bug fixed: the review-widget detector matched parts of words, so a logo file named `…-removebg-preview.png` (Piquete) or a `#preview-container` (Neuroclin) counted as a review widget, and that forces `reviews_visible` to pass with a box on the wrong element. It now matches whole words only (`operating-hours` no longer matches either), with a worker test. Snapshots taken before the fix keep the old candidates, so recapture piquete-reparacoes and neuroclin. Draft labels for the 4 new sites are written (still unreviewed, 4 CHECK notes).
- Bug fixed: the hours rule forced `hours_visible` to pass on any "day + time range" line, so a class timetable (clinicagirassol.pt: "Yoga — Quartas: 19h às 20h") counted as opening hours. It now needs an hours word nearby (horário, aberto, encerra, opening hours, atendimento, funcionamento…); otherwise the AI decides. Checked on all 17 snapshots: only Girassol changes. - Eval now shows what the AI leaned to on unsure answers and accuracy at thresholds 0.5–0.8. On draft labels, 0.6 removes nearly all unsure answers for one extra disputed CTA answer (Neuroclin). Live threshold stays 0.7 until the labels are reviewed.
- The AI's hours question was ambiguous ("opening hours or availability (days and times)"): it called Girassol's class timetable hours and Rei da Canalização's "Atendimento 24h" not hours. It now asks when the business itself is open or answers, counts "24h"/"24/7"/"every day", and excludes class/event timetables. Note: AI answers vary between runs (e.g. Rei da Canalização's CTA flipped pass→fail between two runs), so single-site changes of one run are not proof.
- Decided (2026-12-10): one clear CTA passes with a main button plus a quieter secondary one; a repeated copy of the same action doesn't compete; it fails when two different actions look equally important (e.g. same-size Call + WhatsApp). The AI question now says so.
- The AI fakes in tests are hand-written, not recordings. Replace them with recorded real replies.
- Railway trial: move to Hobby before it ends.

## Stage 3 — product features · DONE (2026-12-12)

- [x] History: the Audits table shows each audit's real status and the reason for a failure (built in Stage 1).
- [x] Re-run: button on the report, `force: true`, counts against the quota (built in Stage 2).
- [x] Cancel (checked live 2026-12-10: bichomix.pt cancelled after fetch; status cancelled, later steps skipped, no score, job removed). `POST /cancel-audit` (Edge Function, JWT checked, calls `cancel_audit` as the service role). The audit becomes `cancelled`, unfinished steps become `skipped`, and the job row is deleted, so the worker's next heartbeat fails and it aborts (within ~15s). Triggers stop a worker that's still finishing from overwriting the cancellation or its steps. Running screen: "Cancel audit" → "Stop this audit? It still counts as one of today's audits." → "Yes, cancel". Tests: 5 function, 4 DB.
- [x] Share links (checked live 2026-12-10: Canalizador de Lisboa shared, opened signed-out with screenshot; a changed token shows "Report not available"). "Copy share link" on a finished report calls `create_share_token` (owner only, finished audits only, 64 hex chars, reused once made) and copies `/r/<token>`. `/r/:shareToken` is public and read-only: it calls the `shared-report` Edge Function (public; the token is the key), which returns that one report via `get_shared_report` plus a 1-hour signed screenshot URL, and strips storage paths (they contain the owner's id). `noindex` via a robots meta tag, an `X-Robots-Tag` header on `/r/*` (vercel.json), and on the function's response. The report body is one shared component (`ReportBody`) for both pages. Tests: 3 function, 1 DB.
- [x] Flags (checked on the live site). "Flag" on each checklist row (owner's report only, not share pages) opens a note box (optional, ≤1000 chars); Save / Remove flag. `POST /flag-check` (JWT) calls `flag_check` (service role): owner's check results only, one flag per user per check (re-flagging updates the note), remove deletes it. Users read their own flags through RLS. To feed the eval set, flagged results can be listed with SQL (check, site, result, evidence, note). Tests: 3 function, 1 DB.
- [x] PDF export (checked on the live site: report.pdf stored, print token cleared, margins fixed). After the summary is saved, the worker sets a 5-minute print token (64 hex), opens `PUBLIC_SITE_URL/audits/:id/print?t=…` in its own Chromium (not the capture browser, whose dead proxy would block it), waits for `data-print-ready`, prints A4, stores `report.pdf` next to the screenshot, then clears the token. A failed PDF never fails the audit; the report just shows "No PDF for this audit". The print page reads through `get_print_report` (token must match and be unexpired; strips owner id, storage paths, tokens and AI cost). Content: score, 4 categories, plain-English summary, top 3 fixes, and a booking box only if `BOOKING_URL` is set in Vercel. Only audits run after this deploy have a PDF. Tests: 4 worker (fake renderer, failure path, real render, error page), 1 DB.
- [x] 90-day retention (checked on the live site: a backdated audit, its checks and its 6 files were deleted within a minute of the worker starting). The worker sweeps a minute after start, then hourly: audits created more than `RETENTION_DAYS` (90) ago lose their stored files first (`audit-artifacts/<user>/<audit>/`), then the row, which cascades to steps, checks, fixes, flags and the queue row. If the files can't be deleted the row stays and the next sweep retries, so no file is left without its audit. Batches of 50, at most 1000 audits per sweep. Tests: 3 worker.
- [x] Account deletion (checked on the live site: test account, its audit and files gone, no orphans; fixed the final page, which went to sign-in). Account (header) → Delete account: type DELETE, then "Delete my account". `POST /delete-account` (JWT): refuses while an audit is queued or running (the worker could still upload files), deletes every stored file under `<user>/`, checks none are left, then deletes the auth user, which cascades to profile, audits, steps, checks, fixes, flags and queue rows. If the files can't be deleted the account is kept. Signs out and shows "Your account is deleted". The deployed function's `_shared/schemas.ts` is a subset holding only `DeleteAccountRequest`. Tests: 4 function.
- [x] E2E suite (4 of 4 passed against the live site on 2026-12-12; the throwaway user, its audits and files were all removed). `tests/e2e/main-path.spec.ts` (Playwright, `pnpm test:e2e`), against the deployed site by default. Creates a throwaway user with the service role key (no email sent), signs in with a real one-time code, then: empty audits page and quota; audit of `/e2e/fixture.html` (the shared good fixture, served by Vercel, noindex) through the running steps to the report and the stored PDF; `/robots-test` fails with the robots message; deletes the account from the Account page. If a run fails part-way, afterAll removes the user and files. Each run: one real audit (a few cents of AI) and 2 of the 10 audits per network per day. How to run: tests/e2e/README.md.
## Stage 4 — full design · DONE
- Design system: tokens in `tailwind.config.ts`, self-hosted fonts (Inter, Instrument Serif italic, IBM Plex Mono via fontsource), `.btn-solid` / `.btn-ghost` / `.glass` / `.card` / `.eyebrow` / `.atmosphere` in `index.css`, logo mark, pill status badges. Reduced-motion rule kept.
- App header: wordmark, Audits/Account pills, today's quota meter, account menu (email, Account, Sign out; Escape closes and returns focus), skip link.
- Home (`/audits`), built from the approved mockup v3 (12 Dec): compact hero with the form in the first screen; your newest finished audit on a phone with the checked elements lit up and labelled with leader lines (boxes from the page, names from the checklist); before the first audit, a real audit shown as a labelled example (`lib/example.ts`, share link of audit 2648f301); sites grouped with scores coloured by Lighthouse bands (90+/50–89/<50), trend bars only from 3 runs; "All runs" collapsed. Checked locally against real data (Supabase replies mocked) on desktop, tablet and phone; keyboard walkthrough of Home passes. Not yet checked live.
- Home review fixes (12 Dec): the hero card shows the top fix; failure labels use fixed problem wording per check (`checks.ts` `problem`); sites come from `list_sites()` over ALL runs (was the latest 50); "All runs" pages 50 at a time; audits in progress get a banner; out of audits shows the reset countdown and a link to the latest report; returning users get a short heading; site cards drop thumbnails, rank finished results first and show the change since the first run; phone shows the lit-up screenshot too; routes are code-split and backdrop blurs removed; "/100" contrast raised. Lighthouse (local, /login, mobile): performance 96, accessibility 100, best practices 96. Main JS chunk is still 572 KB (166 KB gzip; React, router, supabase-js, zod).
- Example audit is pinned (`audits.pinned`), so retention keeps it; it goes only if the owner's account is deleted.
- Running (`/audits/:id/running`), from the approved mockup (12 Dec): live elapsed timer and step count, progress bar, step timeline with real durations and worded details (`lib/running.ts`), results cards that fill in as steps finish, captured phone screen with an "AI reading" sweep during the checklist step, retry/failed/skipped states, cancel confirm. Checked locally with mocked replies (start, mid-run, retrying + reduced motion; desktop and phone).
- Report (`/audits/:id`) and the shared report (`/r/:token`), from the approved mockup (12 Dec): header with Run again / Share link / Export PDF, sticky section bar, animated score gauge and category cards (count-up, ticks, bars; `lib/motion.ts`, all off under reduced motion), plain-English summary, evidence panel that says why a failure has no marker, ranked fix cards, checklist table (cards on phone) with Flag, measured details. Run N of M and change since first run (`lib/report.ts`). Checked locally with the real 10 Dec santamadalena.pt data (desktop, phone, reduced motion, keyboard order).
- Motion on Home (scores count up, the hero phone fades in and its checked elements light up one by one with their lines and labels, site cards and trend bars animate in) and Running (step icons pop on each change, result cards pop in and count up). All off under reduced motion.
- Running checked live (13 Dec, canalizadordelisboa.pt): timer, real step times, result cards counting up, screenshot, progress bar and redirect to the report all worked; no console errors. Not seen live: the "AI reading" sweep (checklist step took 4.6 s) and the 375px view.
- Sign in and Account (mockup approved 13 Dec): sign-in page with the form first on phones, expired-link notice, "Check your inbox" with a 60 s resend lock, styled "Signing you in…"; Account shows today's quota with reset time, audit and site counts from the user's own runs, the data rules, sign out, and a delete section that opens on request; calm "account deleted" page. E2E delete test updated for the extra "Delete account…" click (not run here: the sandbox can't reach Supabase).
- PDF summary (mockup approved 13 Dec): page 1 follows the canvas (lockup, "Prepared for" site, dark score box with four category scores, "What this means", top 3 fixes, booking box only when BOOKING_URL is set); then every fix with what was found, impact, effort and category, and the enquiry checklist with Pass/Fail/Unsure. The worker waits for fonts and adds a "site · Second Look report · Page X of Y" footer. Title is the site, not a business name, because the product doesn't collect one.
- Stage 4 screens all built.
- Keyboard-only walkthrough on the live site (14 Dec, 1440px and 522px): skip link, header nav, account menu (Enter opens, Escape closes and returns focus), audits form, site cards, All runs, report section links, "Fix N →" links and every Flag button all reachable with a visible focus ring. Found and fixed: opening a Flag form, "Cancel audit" or "Delete account…" dropped focus to the top of the page. Now focus goes into the form (the note, "Keep running", the DELETE box) and back to the button when it closes; Escape closes the Flag form.
- Confirmed live 14 Dec: focus fix on Flag, Delete account and Cancel audit (during a real canalizadordelisboa.pt run, score 81). That run's PDF came from the updated worker: 2 pages in the new layout, fonts loaded, "Page X of 2" footer.
- Stage 4: DONE.
## Stage 5 — landing page and launch · NOT STARTED
## Stage 6 — README and case study · NOT STARTED

## Stage 5 — landing and launch · IN PROGRESS
- packages/shared/src/claims.ts: checksCount (from the check library, unit-tested), freeTierLine (from the quota default, tested), evidencePerAnswer, medianDurationSeconds hidden (measured 14 Dec: 15 completed audits, median 37.3 s; shown from 20).
- Landing page `/` from the approved mockup (14 Dec): hero with TypingBox (pure timing in lib/typing.ts, reduced-motion test), stats row from CLAIMS, sample report = the pinned real audit of canalizadordelisboa.pt (12 Dec, score 80) loaded from its share link (annotated screenshot, 8 answers, gauge, fix), the 8 checks with their reasons, How it works, closing CTA, footer. Headline changed from the canvas ("judged by people" isn't true while eval labels are unreviewed drafts).
- /privacy, /terms, /bot drafts with the "Draft. Review before launch." note, built from config (retention, quota, viewport, redirects, timeouts, user agent). Contact address comes from CONTACT_EMAIL (Vercel env); unset shows "[contact address to be added before launch]". 404 page in the app style.
- SEO: title and description, canonical, Open Graph and Twitter cards with a 1200×630 og.png (rendered from the brand fonts), SVG favicon, sitemap.xml (/, /privacy, /terms, /bot), robots.txt (app, account, share and auth paths disallowed; sitemap listed), per-route tab titles. Share pages stay noindex. A claims test guards the "8 checks" in og.png and the meta tags. CONTACT_EMAIL set in Vercel (14 Dec).
- Security headers (apps/web/vercel.json, all paths): CSP (scripts self only; styles self + inline style attributes; images/connect self + the Supabase project incl. wss for Realtime; frame-ancestors 'none'; object-src 'none'; base-uri/form-action self; upgrade-insecure-requests), HSTS 2 years incl. subdomains, X-Content-Type-Options nosniff, Referrer-Policy strict-origin-when-cross-origin, X-Frame-Options DENY, Permissions-Policy, COOP same-origin. Checked locally under the CSP: landing, privacy, login, audits, account and report load with no violations.
- Still to do: observability (/admin/stats, Sentry if DSN), Lighthouse CI ≥90, run Second Look on its own landing page.
