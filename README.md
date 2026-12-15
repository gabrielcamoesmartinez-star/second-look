# Second Look

**See why your website loses enquiries.** Paste a local business's website and Second Look opens it on a phone-sized screen, checks what stops a visitor getting in touch, and gives the fixes ranked by impact, with the evidence behind every answer.

Live: **https://second-look-pink.vercel.app** · Built by Gabriel Martinez for GC Studio.

![Second Look demo: a real audit of a Lisbon plumber's website, from the landing page to the finished report](docs/demo.gif)

*A real audit, recorded on the live site on 15 Dec 2026 (41 s, screenshots with crossfades).*

---

## The problem

Most small local businesses (plumbers, clinics, barbers, vets) get their work through calls, bookings and contact forms. Their websites are judged by people on phones, in a few seconds. Generic audit tools answer a different question: they report performance scores and SEO warnings, not "can a customer call you from the first screen?" or "does the page say where you work?".

Second Look answers the questions a local customer actually asks, and shows its working:

- **8 enquiry checks** on a 390 px screen: tap-to-call, a booking or contact action, one clear call to action, location, reviews, opening hours, contact form length and LocalBusiness data.
- **Measured scores** from Google PageSpeed (speed, accessibility) and SEO rules.
- **Evidence for every answer.** A box on the screenshot where the browser found the element, or the text that settled it. Unsure answers are shown as unsure, never guessed.
- **Fixes from a fixed library**, ranked by impact and effort. The AI never writes a fix.
- **A plain-English summary** written only from the results on the page, plus a share link and a PDF.

## Architecture

```mermaid
flowchart LR
  subgraph Browser
    W[React app<br/>Vercel]
  end
  subgraph Supabase
    EF[Edge Functions<br/>create-audit · cancel · flag<br/>share · delete-account]
    DB[(Postgres<br/>audits · steps · results<br/>jobs queue · RLS)]
    RT[Realtime]
    ST[Storage<br/>screenshots · PDFs]
    AU[Auth<br/>email magic link]
  end
  subgraph Worker["Worker (Docker, Railway)"]
    Q[Job loop<br/>SKIP LOCKED claim<br/>heartbeat · requeue]
    PW[Playwright Chromium<br/>no direct network]
    SF[safeFetch<br/>DNS + IP checks]
    R[Rules]
    AI[Claude<br/>Zod-validated]
  end
  PSI[Google PageSpeed]
  Site[(Audited site)]

  W -- JWT --> EF
  EF -- reserve_audit: quota + audit + job<br/>in one transaction --> DB
  W -- reads own rows --> DB
  RT -- step updates --> W
  Q -- claim / heartbeat --> DB
  Q --> PW --> SF --> Site
  Q --> PSI
  PW -- page facts + boxes --> R
  R -- candidates, no coordinates --> AI
  Q -- results, fixes, summary --> DB
  Q -- screenshot, PDF --> ST
  DB --> RT
```

An audit, end to end:

1. The browser calls `POST /functions/v1/create-audit` with the user's JWT.
2. The Edge Function validates the body with Zod, normalises the URL, resolves DNS and rejects any non-public address, then calls `reserve_audit()`. That one transaction checks the per-user and per-IP daily quotas, returns a result from the last 24 h if there is one (no quota used), or inserts the audit, its step rows and a job.
3. A worker claims the job and runs **fetch → performance → accessibility → SEO → checklist AI → summary**, writing each step's status to `audit_steps`.
4. The Running screen follows `audit_steps` over Realtime and opens the report when it finishes.

```
apps/web         React 18 · Vite · TypeScript · Tailwind · React Router. Landing page is its own light entry.
apps/worker      Node 20 · TypeScript · Playwright. The audit pipeline, a long-lived job worker in Docker.
packages/shared  Zod schemas, the check library, rules, scoring, fixes, URL/SSRF logic, landing claims.
supabase/        Migrations (schema, RLS, queue, stats), Edge Functions, local config.
evals/           17 snapshotted real sites, hand labels, the eval runner and results.
tests/           RLS + queue tests on real Postgres, Edge Function tests, end-to-end test.
```

## The job queue

The queue is a Postgres table, `jobs`, in the same database as the audits. A worker claims work like this:

```sql
with next as (
  select audit_id from jobs
  where locked_by is null and run_after <= now()
  order by run_after
  for update skip locked
  limit 1
)
update jobs set locked_by = $worker, locked_at = now(), heartbeat_at = now(), attempts = attempts + 1
from next where jobs.audit_id = next.audit_id
returning jobs.audit_id, jobs.attempts;
```

- **`FOR UPDATE SKIP LOCKED`.** A worker skips rows another worker is claiming instead of waiting, so many workers can poll and no job is claimed twice. A test checks this with two concurrent connections.
- **Heartbeats every 15 s.** `heartbeat_job` only succeeds for the worker holding the lock. If it returns false, the worker has lost the job and stops.
- **Stale-job recovery.** Every 30 s, `requeue_stale_jobs` unlocks any job whose heartbeat is over 2 minutes old so it runs again. After 3 attempts the audit is marked failed, so one bad URL can't loop forever.
- **Graceful shutdown.** On SIGTERM the worker stops claiming and gives running jobs 20 s. Anything still running is aborted and handed back with `release_job`, which doesn't count as an attempt.
- **Idempotent steps.** A re-run overwrites its outputs (upserts, `upsert: true` uploads), so running a job twice is safe.
- **Cancel** marks the audit cancelled in one transaction. Database triggers then ignore any later writes from a worker still finishing, so a cancellation is never overwritten.

**Why not Redis or a hosted queue?** Audits come a few a minute at most. Keeping the job in the same database means the quota check, the audit row and the enqueue happen in one transaction, and there is one less service to run, secure and pay for.

## Why rules plus AI, and why the AI never outputs coordinates

Each check is answered by the cheapest thing that can answer it reliably:

| Check | Answered by |
|---|---|
| Tap-to-call in the first screen | rule |
| Contact form has 4 fields or fewer | rule |
| LocalBusiness structured data | rule |
| Booking, quote or contact action in the first screen | rule + AI |
| Reviews, ratings or trust signals visible | rule + AI |
| Opening hours visible | rule + AI |
| One clear primary call to action | AI |
| Location or service area stated | AI |

- **Rules first.** Whether a `tel:` link sits above the fold is a fact the browser can measure, so no model is asked. Rules also settle a rule+AI check outright when they find proof, such as a review widget or opening hours in the page text.
- **The AI judges, the browser locates.** The browser collects candidates (buttons, links, forms, review widgets), each with a selector and a box measured from the real layout. The model sees the screenshot, the visible text and the candidate list, and answers with pass/fail, a confidence and the **id of a candidate** as evidence. Its reply is validated with Zod; an invalid reply gets one retry, and a second failure marks the check unsure.
- **Why no coordinates.** Vision models are poor at pixel positions, and a box drawn in the wrong place looks like proof while being wrong. Every box on the report comes from the browser, through the candidate the model picked. The model can't invent an element that isn't on the page, and it can't place a marker.
- **Unsure is an answer.** Below 70% confidence an answer is shown and scored as unsure, not counted as pass or fail. A check with nothing to judge (no contact form) is "Doesn't apply" and left out of the score.
- **Fixes and summary are fenced.** Fixes come from a fixed library keyed by check. The summary is written from the results only, must be 3 paragraphs within a length limit, and is dropped (the report is marked partial) if it fails validation.

## Eval results

`evals/` holds 17 real Portuguese local-business sites, snapshotted (HTML, screenshot, page facts) so a run is repeatable, with a label file per site. `pnpm eval` runs the checklist on the snapshots and writes [evals/results.md](evals/results.md). It calls the real model, so in CI it is a manual workflow.

> **Read this first.** The labels are still drafts written by Claude, not yet checked by a person. The accuracy below compares one AI with another and may overstate how good the checker is. The numbers become a real measurement once the labels are reviewed.

Run of 10 Dec 2026, model `claude-haiku-5-5`, 17 sites, threshold 0.7 (live):

| Check | Source | Accuracy (decided answers) | Unsure |
|---|---|---|---|
| Tap-to-call in the first screen | rule | 100% | 0% |
| Booking, quote or contact action | rule + AI | 100% | 6% |
| One clear primary call to action | AI | 79% | 18% |
| Location or service area stated | AI | 100% | 6% |
| Reviews, ratings or trust signals | rule + AI | 100% | 13% |
| Opening hours visible | rule + AI | 100% | 0% |

"One clear call to action" is the weakest check: the model often calls two prominent buttons competing where the label says one leads. Contact form and LocalBusiness checks are pure rules and have no labels yet. The results file also compares thresholds from 0.5 to 0.8 and lists every disagreement with its evidence.

## Cost per audit

Measured in production, 27 Nov – 15 Dec 2026:

- **AI: about $0.002 per finished audit.** $0.047 in total over 24 finished audits (checklist and summary, `claude-haiku-5-5`). In the eval run, the checklist alone cost $0.0009 per site.
- **PageSpeed:** free (Google's API with a key).
- **Hosting:** Vercel and Supabase free tiers; the worker on Railway, about $5 a month.
- **Guards:** each run's tokens are priced and added to `ai_spend`. When the day's spend reaches `DAILY_AI_BUDGET_USD` ($0.50 live), AI checks pause and rules still run. Users get 3 audits a day; repeating a URL within 24 h returns the last result and uses nothing.

Median audit time: 37 s.

## Security

- **SSRF.** Only http/https on ports 80/443, no credentials in the URL. Every address a host resolves to must be public unicast, which blocks private, loopback, link-local/metadata, CGNAT and reserved ranges, and IPv6 forms that wrap IPv4 (mapped, 6to4, NAT64, Teredo). Checked in the Edge Function, then again in the worker for every request.
- **The browser has no network.** Chromium starts with a dead proxy. Every request is intercepted and fetched by `safeFetch`, which resolves DNS itself, checks each address and connects to the IP it checked, so DNS rebinding can't slip in between. Redirects are followed by the worker, one checked hop at a time, up to 5.
- **Limits.** 30 s navigation timeout, 10 MB HTML cap, 40 MB page budget, GET only, no WebSockets or service workers. `robots.txt` is respected for `SecondLookBot` ([what it does](https://second-look-pink.vercel.app/bot)).
- **Row Level Security.** Users can only read their own rows. All writes go through the service role (worker, Edge Functions), so quotas can't be bypassed from the browser. Service-only functions have `EXECUTE` revoked from `anon` and `authenticated`; the stats page is a `security definer` function that refuses anyone not in `app_admins`.
- **No secret reaches the browser.** The web build reads only the Supabase URL and anon key, through explicit `define`s, never an env prefix. CI builds with decoy secrets set and scans the bundle for key patterns and service-role JWTs.
- **Share links** are long random tokens. The shared view drops the owner, tokens, file paths and AI costs.
- **Headers.** A strict Content Security Policy (`script-src 'self'`, no `eval`, named Supabase and Sentry hosts), HSTS, `nosniff`, `frame-ancestors 'none'`, a tight Permissions-Policy and COOP.
- **Error reporting** (Sentry, EU) sends no user, IP, cookies, headers, bodies, query strings or AI prompts, and scrubs tokens and emails from messages.
- **Data retention.** Audits and their files are deleted after 90 days; users can delete their account and everything with it.

## Known limits

- **The checklist assumes a local business.** It runs the same 8 checks on every site, so a software product or an online-only shop "fails" checks that don't fit it. Running Second Look on its own landing page shows this: 50/100, mostly for missing opening hours and an address.
- **Eval labels are unreviewed** (see above), and 17 sites is a small set, all in Portugal.
- **One page, one screen size.** It audits the URL given, at 390 px, not the whole site or desktop.
- **Sites that ask crawlers to stay out** (robots.txt) or block bots can't be audited; the report says why.
- **PageSpeed** is Google's lab test from their servers, so speed can differ from a real phone.
- **The AI reads the screenshot**, so content in carousels or behind tabs on the first screen can be missed.

## What's next

- **More checklists:** pick the right one per site (local service, restaurant, clinic, online shop), starting with a "this isn't a local business" path.
- **Google Business Profile comparison:** check the site's name, phone, address and hours against the business's profile.
- **Batch mode:** audit a list of sites for an agency, with a summary sheet.

---

## Run it locally

You need **Node 20+**, **pnpm 9**, **Docker** (running) and the **Supabase CLI** (`brew install supabase/tap/supabase`, or use `npx supabase` in place of `supabase` below). You also need a Google PageSpeed API key. An Anthropic key is optional: without it the AI checks are marked unsure and there is no summary, and everything else works.

**1. Install**

```bash
git clone https://github.com/gabrielcamoesmartinez-star/second-look.git
cd second-look
pnpm install
npx playwright install chromium
```

**2. Start Supabase locally** (Postgres, Auth, Realtime, Storage and a test inbox, in Docker)

```bash
supabase start
supabase db reset
```

`supabase start` prints an **API URL**, an **anon key** and a **service_role key**. Run `supabase status` to see them again.

**3. Configure**

```bash
cp .env.example .env
```

Fill in `.env`:

| Variable | Value |
|---|---|
| `SUPABASE_URL` | `http://127.0.0.1:54321` |
| `SUPABASE_ANON_KEY` | the anon key from `supabase status` |
| `SUPABASE_SERVICE_ROLE_KEY` | the service_role key from `supabase status` |
| `PAGESPEED_API_KEY` | your key: Google Cloud Console → APIs & Services → enable "PageSpeed Insights API" → Credentials → Create credentials → API key |
| `IP_HASH_SALT` | any long random string, e.g. the output of `openssl rand -hex 32` |
| `ANTHROPIC_API_KEY` | optional, from console.anthropic.com |

Leave the rest as they are. `PUBLIC_SITE_URL` is already `http://localhost:5173`.

**4. Run**

In one terminal, the Edge Functions:

```bash
supabase functions serve --env-file .env
```

In a second terminal, the web app and the worker together:

```bash
pnpm dev
```

**5. Run an audit**

1. Open http://localhost:5173 and click **Run a free audit**.
2. Enter your email and click **Email me a link**.
3. Open the local test inbox at http://localhost:54324, open the newest email and click the sign-in link.
4. Enter a public website, for example `example.com`, and click **Run audit**.
5. The Running screen shows each step; the report opens when it's done (usually under a minute).

### Tests

```bash
pnpm typecheck
pnpm test:unit                                     # shared logic, web helpers, evals tooling
pnpm test:functions                                # create-audit: auth, validation, SSRF, quotas
pnpm test:integration                              # the worker on real Chromium against local fixture sites
eval "$(scripts/pg-test.sh)" && pnpm test:db       # RLS, quotas and the queue on real Postgres
pnpm eval                                          # the checklist on the 17 snapshotted sites (needs ANTHROPIC_API_KEY)
```

CI runs typecheck, tests, the bundle secret scan and the build on every push, and Lighthouse on the live site after each deploy (fails under 90 in any category).

### Deploying

- **Supabase:** `supabase link --project-ref <ref>`, `supabase db push`, set the Edge Function secrets (`PUBLIC_SITE_URL`, `IP_HASH_SALT`, `AUDITS_PER_USER_PER_DAY`, `AUDITS_PER_IP_PER_DAY`), then `supabase functions deploy`.
- **Worker:** any Docker host; this one runs on Railway with the Dockerfile builder (`apps/worker/Dockerfile`, build context the repo root). Set `SUPABASE_URL`, `SUPABASE_SERVICE_ROLE_KEY`, `PAGESPEED_API_KEY`, `PUBLIC_SITE_URL`, `ANTHROPIC_API_KEY`, `WORKER_CONCURRENCY` and optionally `SENTRY_DSN`.
- **Web:** Vercel, root directory `apps/web`. Set `SUPABASE_URL`, `SUPABASE_ANON_KEY`, `AUDITS_PER_USER_PER_DAY`, and optionally `CONTACT_EMAIL`, `BOOKING_URL`, `SENTRY_DSN`.

Each variable, and where it lives in production, is listed in [.env.example](.env.example). What works, what was checked and when, is in [STATUS.md](STATUS.md).
