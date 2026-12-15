import { hostname } from 'node:os';
import { randomUUID } from 'node:crypto';
import { chromium } from 'playwright';
import { botUserAgent, ERROR_COPY, MAX_CONCURRENT_JOBS } from '@second-look/shared';
import { loadEnv } from './env.ts';
import { createLogger } from './log.ts';
import { createRunner } from './jobRunner.ts';
import { BROWSER_ARGS } from './pipeline/capture.ts';
import { createSafeFetch, defaultResolver } from './net/safeFetch.ts';
import { createPageSpeedClient } from './pipeline/pagespeed.ts';
import { createAnthropicClient } from './ai/anthropic.ts';
import { runAudit } from './pipeline/run.ts';
import { createPdfRenderer } from './pipeline/pdf.ts';
import type { Browser } from 'playwright';
import { captureCrash, flushSentry, initSentry, withSentry } from './sentry.ts';
import { serviceClient, supabaseWorkerStatus, supabaseBlobs, supabaseQueue, supabaseRetention, supabaseStore } from './supabase.ts';
import { sweepExpired } from './retention.ts';

const env = loadEnv();
const workerId = `${hostname()}-${process.pid}-${randomUUID().slice(0, 8)}`;
const version = process.env['RAILWAY_GIT_COMMIT_SHA']?.slice(0, 7) ?? '0.1.0';
const sentryOn = initSentry(env.SENTRY_DSN, version);
const baseLog = createLogger({ service: 'worker', worker_id: workerId });
// error() also goes to Sentry when SENTRY_DSN is set.
const log = sentryOn ? withSentry(baseLog, { worker_id: workerId }) : baseLog;
log.info('worker starting', { version, sentry: sentryOn });

const db = serviceClient(env.SUPABASE_URL, env.SUPABASE_SERVICE_ROLE_KEY);
const store = supabaseStore(db);
const blobs = supabaseBlobs(db);
const queue = supabaseQueue(db, workerId);
const pagespeed = createPageSpeedClient(env.PAGESPEED_API_KEY);
const safeFetch = createSafeFetch({ resolve: defaultResolver });
const userAgent = botUserAgent(env.PUBLIC_SITE_URL);
const ai =
  env.ANTHROPIC_API_KEY && env.CLAUDE_MODEL ? createAnthropicClient({ apiKey: env.ANTHROPIC_API_KEY, model: env.CLAUDE_MODEL }) : null;
const pricing = { inputPerMTok: env.AI_INPUT_USD_PER_MTOK, outputPerMTok: env.AI_OUTPUT_USD_PER_MTOK };
if (!ai) log.warn('ANTHROPIC_API_KEY not set: AI checks will be marked unsure');

const browser = await chromium.launch({
  executablePath: env.CHROMIUM_PATH,
  // Every request is fulfilled by safeFetch via route(). The dead proxy means anything
  // that slips past route() (it shouldn't) fails instead of reaching the network.
  args: [...BROWSER_ARGS],
});

// A second browser for the PDF only: it opens our own print page, so it has no dead proxy.
let pdfBrowser: Promise<Browser> | null = null;
const pdf = createPdfRenderer({
  siteUrl: env.PUBLIC_SITE_URL,
  getBrowser: () => (pdfBrowser ??= chromium.launch({ executablePath: env.CHROMIUM_PATH, args: ['--disable-dev-shm-usage'] })),
});

const runner = createRunner({
  queue,
  concurrency: Math.min(env.WORKER_CONCURRENCY, MAX_CONCURRENT_JOBS),
  log,
  run: (auditId, signal, jobLog) =>
    runAudit(auditId, { store, blobs, pagespeed, browser, safeFetch, userAgent, log: jobLog, signal, ai, pricing, dailyAiBudgetUsd: env.DAILY_AI_BUDGET_USD, pdf }),
  onCrash: (auditId, err) => {
    if (sentryOn) captureCrash(err, auditId);
    return store.updateAudit(auditId, {
      status: 'failed',
      error_code: 'internal',
      error_message: ERROR_COPY.internal.message,
      completed_at: new Date().toISOString(),
    });
  },
});

runner.start();

// Heartbeat for /admin/stats. The version is the deployed commit on Railway, else the package version.
const workerStatus = supabaseWorkerStatus(db, workerId);
const reportStatus = () =>
  workerStatus
    .report({ dailyAiBudgetUsd: env.DAILY_AI_BUDGET_USD, concurrency: Math.min(env.WORKER_CONCURRENCY, MAX_CONCURRENT_JOBS), version })
    .catch((e: unknown) => log.warn('worker status report failed', { err: e instanceof Error ? e.message : String(e) }));
void reportStatus();
setInterval(() => void reportStatus(), 60_000).unref();

// 90-day retention: once a minute after start, then hourly. Never overlaps itself.
const retention = supabaseRetention(db);
let sweeping = false;
const sweep = () => {
  if (sweeping) return;
  sweeping = true;
  sweepExpired({ store: retention, blobs: retention, log })
    .catch((e: unknown) => log.error('retention sweep failed', { err: e instanceof Error ? e.message : String(e) }))
    .finally(() => (sweeping = false));
};
setTimeout(sweep, 60_000).unref();
setInterval(sweep, 60 * 60_000).unref();

let shuttingDown = false;
for (const sig of ['SIGTERM', 'SIGINT'] as const) {
  process.on(sig, () => {
    if (shuttingDown) return;
    shuttingDown = true;
    log.info('shutdown requested', { signal: sig });
    void runner
      .stop()
      .then(() => Promise.all([browser.close(), pdfBrowser?.then((b) => b.close()), sentryOn ? flushSentry() : null]))
      .finally(() => process.exit(0));
  });
}
