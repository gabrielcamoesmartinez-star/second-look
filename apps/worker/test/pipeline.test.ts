/**
 * Worker integration: the real pipeline (real Chromium, real HTTP, real
 * SSRF checks) against local fixture sites. PageSpeed is replaced by a
 * synthetic response in the real API shape so CI is deterministic and free.
 */
import { readFileSync } from 'node:fs';
import http from 'node:http';
import type { AddressInfo } from 'node:net';
import { join } from 'node:path';
import { brotliCompressSync, gzipSync } from 'node:zlib';
import { chromium, type Browser } from 'playwright';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { CheckResult, RankedFix, StepName } from '@second-look/shared';
import { inFirstScreen } from '@second-look/shared/checklist.ts';
import type { AiClient, AiRequest } from '../src/ai/anthropic.ts';
import { silentLogger } from '../src/log.ts';
import { createSafeFetch, type SafeFetch } from '../src/net/safeFetch.ts';
import type { AuditPatch, AuditRecord, BlobStore, PageSpeedClient, StepUpdate, Store } from '../src/ports.ts';
import { runAudit } from '../src/pipeline/run.ts';
import { BROWSER_ARGS } from '../src/pipeline/capture.ts';
import { createPdfRenderer, type PdfRenderer } from '../src/pipeline/pdf.ts';

const sharedFixtures = join(__dirname, '..', '..', '..', 'packages', 'shared', 'test', 'fixtures');
const goodHtml = readFileSync(join(sharedFixtures, 'good.html'), 'utf8');
const badHtml = readFileSync(join(sharedFixtures, 'bad.html'), 'utf8');
const psiFixture = JSON.parse(readFileSync(join(__dirname, 'fixtures', 'psi-synthetic.json'), 'utf8')) as unknown;

type Handler = (req: http.IncomingMessage, res: http.ServerResponse) => void;
const servers: http.Server[] = [];
async function serve(handler: Handler): Promise<string> {
  const server = http.createServer(handler);
  servers.push(server);
  await new Promise<void>((r) => server.listen(0, '127.0.0.1', r));
  return `127.0.0.1:${(server.address() as AddressInfo).port}`;
}
const html = (body: string): Handler => (req, res) => {
  if (req.url === '/robots.txt') return void res.writeHead(404).end();
  res.writeHead(200, { 'content-type': 'text/html; charset=utf-8' }).end(body);
};

let browser: Browser;
const hosts: Record<'good' | 'bad' | 'robots' | 'slow' | 'redirect' | 'loop' | 'overlay' | 'gzip' | 'throttle' | 'straddle' | 'iconlink', string> = {
  good: '', bad: '', robots: '', slow: '', redirect: '', loop: '', overlay: '', gzip: '', throttle: '', straddle: '', iconlink: '',
};
const throttleStats = { peak: 0, refused: 0 };
const blockedRequests: string[] = [];
let safeFetch: SafeFetch;

beforeAll(async () => {
  hosts.good = await serve(html(goodHtml));
  hosts.bad = await serve(html(badHtml));
  hosts.gzip = await serve((req, res) => {
    if (req.url === '/robots.txt') return void res.writeHead(404).end();
    if (req.url === '/blocked.svg') return void res.writeHead(403, { 'content-type': 'text/html' }).end('<h1>Forbidden</h1>');
    if (req.url === '/style.css') {
      return void res.writeHead(200, { 'content-type': 'text/css', 'content-encoding': 'br' }).end(brotliCompressSync(Buffer.from('#gz{width:123px;height:45px;display:block}')));
    }
    res.writeHead(200, { 'content-type': 'text/html', 'content-encoding': 'gzip' }).end(
      gzipSync(Buffer.from('<!doctype html><html lang="en"><head><link rel="stylesheet" href="/style.css"><title>Compressed page test</title></head><body><a id="gz" href="tel:+351210000000">Call</a><img src="/blocked.svg" alt=""></body></html>')),
    );
  });
  // Rate-limited server: 429 if more than 4 requests are in flight, and on the first hit of each asset.
  {
    let inFlight = 0;
    const seen = new Set<string>();
    const assets = Array.from({ length: 12 }, (_, i) => `/a${i}.css`);
    hosts.throttle = await serve((req, res) => {
      if (req.url === '/robots.txt') return void res.writeHead(404).end();
      if (req.url === '/') {
        const links = assets.map((a) => `<link rel="stylesheet" href="${a}">`).join('');
        return void res.writeHead(200, { 'content-type': 'text/html' }).end(`<!doctype html><html lang="en"><head>${links}<title>Throttle test page</title></head><body><a id="t" href="tel:+351210000000">Call</a></body></html>`);
      }
      inFlight += 1;
      throttleStats.peak = Math.max(throttleStats.peak, inFlight);
      setTimeout(() => {
        inFlight -= 1;
        if (inFlight >= 4 || !seen.has(req.url ?? '')) {
          seen.add(req.url ?? '');
          throttleStats.refused += 1;
          return void res.writeHead(429, { 'retry-after': '0', 'content-type': 'text/html' }).end('slow down');
        }
        const css = req.url === '/a11.css' ? '#t{display:block;width:77px;height:33px}' : '';
        res.writeHead(200, { 'content-type': 'text/css' }).end(css);
      }, 30);
    });
  }
  hosts.overlay = await serve(
    html(`<!doctype html><html lang="en"><head><meta name="viewport" content="width=device-width,initial-scale=1"><title>Overlay test page</title></head><body style="margin:0">
      <a href="tel:+351210000000" style="display:block;padding:20px">Call us</a>
      <div style="position:fixed;inset:0;background:rgba(0,0,0,.8);color:#fff;padding:40px">Subscribe to our newsletter! <button>Sign up</button></div>
    </body></html>`),
  );
  // A link that starts just above the fold and runs below it; on '/' a sticky bottom bar covers its on-screen part.
  hosts.straddle = await serve((req, res) => {
    if (req.url === '/robots.txt') return void res.writeHead(404).end();
    const bar = req.url !== '/no-bar';
    res.writeHead(200, { 'content-type': 'text/html' }).end(`<!doctype html><html lang="en"><head><meta name="viewport" content="width=device-width,initial-scale=1"><title>Straddle test</title></head><body style="margin:0">
      <div style="height:820px">Hero</div>
      <a href="tel:+351210000000" style="display:block;height:120px;background:#ddd">Call us</a>
      <div style="height:1500px"></div>
      ${bar ? '<div style="position:fixed;left:0;right:0;bottom:0;height:60px;background:#0a0;z-index:10">Sticky bar</div>' : ''}
    </body></html>`);
  });
  // Phone links whose own inline box is 0×0 because the visible icon inside is a block or a float (clinicadasconchas.pt).
  hosts.iconlink = await serve((req, res) => {
    if (req.url === '/robots.txt') return void res.writeHead(404).end();
    res.writeHead(200, { 'content-type': 'text/html' }).end(`<!doctype html><html lang="en"><head><meta name="viewport" content="width=device-width,initial-scale=1"><title>Icon link test</title></head><body style="margin:0">
      <header style="height:80px;padding:10px">
        <a id="blk" href="tel:+351210000001"><span style="display:block;width:44px;height:44px;border-radius:50%;background:#0af"></span></a>
        <a id="flt" href="tel:+351210000002"><span style="float:right;width:44px;height:44px;background:#0af"></span></a>
        <a id="empty" href="tel:+351210000003"></a>
      </header>
      <div id="logo" class="logo-removebg-preview" style="width:40px;height:40px;background:#333"></div>
      <div id="hrs" class="operating-hours" style="width:40px;height:40px;background:#333"></div>
      <div id="rv" class="elementor-widget-reviews" style="width:120px;height:40px">4.8 ★ Google</div>
      <div style="height:2000px"></div>
    </body></html>`);
  });
  hosts.robots = await serve((req, res) => {
    if (req.url === '/robots.txt') return void res.writeHead(200, { 'content-type': 'text/plain' }).end('User-agent: *\nDisallow: /\n');
    html(goodHtml)(req, res);
  });
  hosts.slow = await serve((req, res) => {
    if (req.url === '/robots.txt') return void res.writeHead(404).end();
    setTimeout(() => res.writeHead(200, { 'content-type': 'text/html' }).end(goodHtml), 10_000).unref();
  });
  hosts.redirect = await serve((req, res) => {
    if (req.url === '/robots.txt') return void res.writeHead(404).end();
    res.writeHead(302, { location: 'http://169.254.169.254/latest/meta-data/' }).end();
  });
  hosts.loop = await serve((req, res) => {
    if (req.url === '/robots.txt') return void res.writeHead(404).end();
    const n = Number(new URL(req.url ?? '/', 'http://x').searchParams.get('n') ?? '0');
    res.writeHead(302, { location: `/?n=${n + 1}` }).end();
  });

  const inner = createSafeFetch({
    resolve: async () => {
      throw new Error('fixtures use IP literals; DNS must not be needed');
    },
    testOnlyAllowedHosts: new Set(Object.values(hosts)),
  });
  safeFetch = async (url, opts) => {
    try {
      return await inner(url, opts);
    } catch (e) {
      blockedRequests.push(url);
      throw e;
    }
  };

  browser = await chromium.launch({ executablePath: process.env['CHROMIUM_PATH'] || undefined, args: [...BROWSER_ARGS] });
}, 30_000);

afterAll(async () => {
  await browser?.close();
  for (const s of servers) s.closeAllConnections();
  await Promise.all(servers.map((s) => new Promise((r) => s.close(r))));
});

type Rec = Omit<AuditRecord, 'status'> & Omit<AuditPatch, 'status'> & { status: string };
class MemoryStore implements Store {
  audits = new Map<string, Rec>();
  steps = new Map<StepName, StepUpdate>();
  history: Array<[StepName, StepUpdate['status'], number | undefined]> = [];
  async getAudit(id: string) {
    return this.audits.get(id) ?? null;
  }
  async updateAudit(id: string, patch: AuditPatch) {
    const cur = this.audits.get(id);
    if (cur) this.audits.set(id, { ...cur, ...patch });
  }
  async updateStep(_id: string, step: StepName, u: StepUpdate) {
    this.steps.set(step, { ...this.steps.get(step), ...u });
    this.history.push([step, u.status, u.attempt]);
  }
  checks: CheckResult[] = [];
  fixes: RankedFix[] = [];
  spend = 0;
  async saveCheckResults(_id: string, r: CheckResult[]) {
    this.checks = r;
  }
  async saveFixes(_id: string, f: RankedFix[]) {
    this.fixes = f;
  }
  async getAiSpendToday() {
    return this.spend;
  }
  async addAiSpend(usd: number) {
    this.spend += usd;
  }
}

/**
 * Fake Claude. Replies are HAND-WRITTEN in the shape the real model returns (not
 * recordings), so CI is deterministic and free. `script` overrides replies in order.
 */
const AI_IDS = ['booking_first_screen', 'single_primary_cta', 'location_stated', 'reviews_visible', 'hours_visible'] as const;
function fakeAi(script: Array<(req: AiRequest) => string> = []): AiClient & { requests: AiRequest[] } {
  const requests: AiRequest[] = [];
  return {
    model: 'fake-model',
    requests,
    async complete(req) {
      requests.push(req);
      const scripted = script.shift();
      if (scripted) return { text: scripted(req), stopReason: 'end_turn', inputTokens: 1000, outputTokens: 200 };
      return { text: defaultReply(req), stopReason: 'end_turn', inputTokens: 1000, outputTokens: 200 };
    },
  };
}
function userText(req: AiRequest): string {
  const c = req.messages[0]?.content;
  return typeof c === 'string' ? c : (c ?? []).map((x) => (x.type === 'text' ? x.text : '')).join('');
}
function defaultReply(req: AiRequest): string {
  if (req.system.includes('summary')) {
    const score = /"overall_score_out_of_100": (\d+|null)/.exec(userText(req))?.[1];
    return JSON.stringify({
      paragraphs: [`Your website scores ${score} out of 100 for turning visitors into enquiries.`, 'The main problems are listed in the fixes below.', 'Start with the first fix.'],
    });
  }
  const booking = /^(c\d+) \| (?:booking|contact) \| first screen/m.exec(userText(req))?.[1] ?? null;
  return JSON.stringify(
    Object.fromEntries(AI_IDS.map((id) => [id, { result: 'pass', confidence: 0.9, evidence: 'Seen on the page.', evidence_element_id: id === 'booking_first_screen' ? booking : null }])),
  );
}
class MemoryBlobs implements BlobStore {
  files = new Map<string, Buffer>();
  async put(path: string, body: Buffer) {
    this.files.set(path, body);
  }
}

const okPsi: PageSpeedClient = { run: async () => psiFixture };

async function audit(url: string, pagespeed: PageSpeedClient = okPsi, opts: { ai?: AiClient | null; spend?: number; budget?: number; pdf?: PdfRenderer; onStore?: (s: MemoryStore) => void } = {}) {
  const store = new MemoryStore();
  opts.onStore?.(store);
  store.spend = opts.spend ?? 0;
  const blobs = new MemoryBlobs();
  store.audits.set('a1', { id: 'a1', user_id: 'u1', input_url: url, status: 'queued' });
  const outcome = await runAudit('a1', {
    store,
    blobs,
    pagespeed,
    browser,
    safeFetch,
    userAgent: 'SecondLookBot/1.0 (+https://test.invalid/bot)',
    log: silentLogger,
    pagespeedBackoffMs: 10,
    navTimeoutMs: 4_000,
    allowAnyPort: true,
    ai: opts.ai === undefined ? fakeAi() : opts.ai,
    pricing: { inputPerMTok: 0.1, outputPerMTok: 0.5 },
    dailyAiBudgetUsd: opts.budget ?? 0.5,
    ...(opts.pdf ? { pdf: opts.pdf } : {}),
  });
  return { outcome, store, blobs, record: store.audits.get('a1')! };
}

describe('pipeline on fixture sites', () => {
  it('good site: complete, screenshots stored, SEO all pass, tel candidate in first screen', async () => {
    const { outcome, record, store, blobs } = await audit(`http://${hosts.good}/`);
    expect(outcome).toBe('complete');
    expect(record.status).toBe('complete');
    expect(record.category_scores?.performance?.score).toBe(66);
    expect(record.category_scores?.accessibility?.score).toBe(83);
    expect(record.category_scores?.seo?.score).toBe(100);
    expect(['fetch', 'performance', 'accessibility', 'seo', 'checklist_ai', 'summary'].map((s) => store.steps.get(s as StepName)?.status)).toEqual([
      'done', 'done', 'done', 'done', 'done', 'done',
    ]);
    const png = blobs.files.get('u1/a1/mobile-first-screen.png');
    expect(png?.subarray(1, 4).toString()).toBe('PNG');
    expect(png?.readUInt32BE(16)).toBe(780); // 390px × deviceScaleFactor 2
    expect(blobs.files.has('u1/a1/page.html')).toBe(true);
    const candidates = JSON.parse(blobs.files.get('u1/a1/candidates.json')!.toString()) as Array<{ kind: string; rect: { y: number }; visible: boolean; fieldCount?: number }>;
    const tel = candidates.find((c) => c.kind === 'tel');
    expect(tel?.visible).toBe(true);
    expect(tel!.rect.y).toBeLessThan(844);
    expect(candidates.find((c) => c.kind === 'form')?.fieldCount).toBe(3);
    expect(candidates.some((c) => c.kind === 'booking')).toBe(true);
  }, 30_000);

  it('bad site: SEO fails, and the metadata-IP image is refused', async () => {
    const { outcome, record } = await audit(`http://${hosts.bad}/`);
    expect(outcome).toBe('complete');
    expect(record.category_scores?.seo?.score).toBe(0);
    expect(blockedRequests).toContain('http://169.254.169.254/latest/meta-data/');
  }, 30_000);

  it('robots disallow: failed with blocked_by_robots, nothing fetched', async () => {
    const { outcome, record, store, blobs } = await audit(`http://${hosts.robots}/`);
    expect(outcome).toBe('failed');
    expect(record.error_code).toBe('blocked_by_robots');
    expect(store.steps.get('seo')?.status).toBe('skipped');
    expect(blobs.files.size).toBe(0);
  }, 30_000);

  it('slow site: fetch_timeout', async () => {
    const { outcome, record } = await audit(`http://${hosts.slow}/`);
    expect(outcome).toBe('failed');
    expect(record.error_code).toBe('fetch_timeout');
  }, 30_000);

  it('redirect to a private IP: ssrf_blocked', async () => {
    const { outcome, record } = await audit(`http://${hosts.redirect}/`);
    expect(outcome).toBe('failed');
    expect(record.error_code).toBe('ssrf_blocked');
  }, 30_000);

  it('redirect loop: too_many_redirects', async () => {
    const { record } = await audit(`http://${hosts.loop}/`);
    expect(record.error_code).toBe('too_many_redirects');
  }, 30_000);

  it('PageSpeed down: retries 3 times, then partial with SEO still done', async () => {
    let calls = 0;
    const failing: PageSpeedClient = {
      run: async () => {
        calls += 1;
        throw new Error('PageSpeed HTTP 500 key=SECRET123');
      },
    };
    const { outcome, record, store } = await audit(`http://${hosts.good}/`, failing);
    expect(calls).toBe(3);
    expect(outcome).toBe('partial');
    expect(record.status).toBe('partial');
    expect(store.steps.get('performance')?.status).toBe('failed');
    expect(store.steps.get('performance')?.detail).not.toContain('SECRET123');
    expect(store.steps.get('seo')?.status).toBe('done');
    expect(store.history.filter(([s, st]) => s === 'performance' && st === 'retrying').map(([, , a]) => a)).toEqual([2, 3]);
  }, 30_000);
});

describe('safeFetch direct', () => {
  it('blocks a private IP literal that is not allow-listed', async () => {
    await expect(safeFetch('http://127.0.0.1:1/', { userAgent: 't', timeoutMs: 1000, maxBytes: 100 })).rejects.toMatchObject({ code: 'ssrf_blocked' });
  });
  it('enforces the byte cap', async () => {
    await expect(safeFetch(`http://${hosts.good}/`, { userAgent: 't', timeoutMs: 2000, maxBytes: 100 })).rejects.toMatchObject({
      code: 'page_too_large',
    });
  });
  it('pins DNS: a hostname that resolves private is blocked before connecting', async () => {
    const f = createSafeFetch({ resolve: async () => ['10.1.2.3'] });
    await expect(f('http://rebind.example/', { userAgent: 't', timeoutMs: 1000, maxBytes: 100 })).rejects.toMatchObject({ code: 'ssrf_blocked' });
  });
});

describe('compressed responses', () => {
  it('decodes gzip HTML and brotli CSS even though we asked for identity', async () => {
    const { outcome, blobs, record } = await audit(`http://${hosts.gzip}/`);
    expect(outcome).not.toBe('failed');
    expect(record.capture_refused_count).toBe(1); // /blocked.svg → 403, shown as a note on the report
    expect(blobs.files.get('u1/a1/page.html')!.toString()).toContain('Compressed page test');
    const tel = (JSON.parse(blobs.files.get('u1/a1/candidates.json')!.toString()) as Array<{ kind: string; rect: { width: number; height: number } }>).find((c) => c.kind === 'tel');
    // The CSS only applies if it was decoded: it sizes the link to 123×45.
    expect(tel?.rect).toMatchObject({ width: 123, height: 45 });
  }, 30_000);

  it('records sub-resources the server refused (e.g. a 403 for our bot), for diagnosis', async () => {
    const browserForTest = browser;
    const { capturePage } = await import('../src/pipeline/capture.ts');
    const c = await capturePage(browserForTest, `http://${hosts.gzip}/`, { safeFetch, userAgent: 't', navTimeoutMs: 4000 });
    expect(c.failedResources).toContainEqual({ url: `http://${hosts.gzip}/blocked.svg`, reason: 'HTTP 403 (text/html)' });
  }, 30_000);
});

describe('politeness', () => {
  it('keeps ≤4 requests in flight per host and retries 429s, so every asset loads', async () => {
    const { blobs } = await audit(`http://${hosts.throttle}/`);
    expect(throttleStats.peak).toBeLessThanOrEqual(4);
    expect(throttleStats.refused).toBeGreaterThan(0); // the server did throttle us…
    const tel = (JSON.parse(blobs.files.get('u1/a1/candidates.json')!.toString()) as Array<{ kind: string; rect: { width: number } }>).find((c) => c.kind === 'tel');
    expect(tel?.rect.width).toBe(77); // …and the retried CSS still applied
  }, 30_000);
});

describe('what counts as on the first screen', () => {
  type C = { kind: string; text: string; rect: { x: number; y: number }; visible: boolean };
  it('cookie banners are hidden before capture; closed off-canvas menu links are not first-screen', async () => {
    const { blobs, store } = await audit(`http://${hosts.good}/`);
    const candidates = JSON.parse(blobs.files.get('u1/a1/candidates.json')!.toString()) as C[];
    const drawer = candidates.find((c) => c.text.includes('closed menu'));
    expect(drawer).toBeDefined();
    expect(drawer!.rect.x).toBeGreaterThanOrEqual(390); // beside the viewport → excluded by inFirstScreen
    // The cookie bar covered the bottom of the screen; after hiding it, the quote link is visible again.
    expect(candidates.find((c) => c.text === 'Get a free quote')?.visible).toBe(true);
    expect(blobs.files.get('u1/a1/page.html')!.toString()).toMatch(/id="cookiebar"[^>]*display: none !important/);
    expect(store.checks.find((c) => c.check_id === 'tap_to_call_first_screen')?.box).not.toBeNull();
  }, 30_000);

  it('an element covered by a non-cookie overlay is not on the first screen, so tap-to-call fails and says why', async () => {
    const { store } = await audit(`http://${hosts.overlay}/`);
    const tel = store.checks.find((c) => c.check_id === 'tap_to_call_first_screen');
    expect(tel?.result).toBe('fail');
    expect(tel?.evidence).toMatch(/something covers it/);
  }, 30_000);

  it('a phone link with a 0×0 box of its own is measured by the icon inside it', async () => {
    const { capturePage } = await import('../src/pipeline/capture.ts');
    const cap = await capturePage(browser, `http://${hosts.iconlink}/`, { safeFetch, userAgent: 't', navTimeoutMs: 4000 });
    // Review widgets: only whole words count ("preview" in a logo filename and "operating" are not reviews).
    expect(cap.candidates.filter((c) => c.kind === 'review_widget').map((c) => c.selector)).toEqual(['#rv']);
    const tel = (n: string) => cap.candidates.find((c) => c.kind === 'tel' && c.text.includes(n));
    for (const n of ['0001', '0002']) {
      const c = tel(n);
      expect(c, n).toMatchObject({ visible: true });
      expect(c!.rect.width, n).toBeGreaterThanOrEqual(40);
      expect(inFirstScreen(c!), n).toBe(true);
    }
    expect(tel('0003')?.visible).toBe(false); // a link with nothing rendered stays invisible
  }, 30_000);

  it('an element that runs below the fold is still checked for covering: a sticky bar over its on-screen part hides it', async () => {
    const { capturePage } = await import('../src/pipeline/capture.ts');
    const covered = await capturePage(browser, `http://${hosts.straddle}/`, { safeFetch, userAgent: 't', navTimeoutMs: 4000 });
    const open = await capturePage(browser, `http://${hosts.straddle}/no-bar`, { safeFetch, userAgent: 't', navTimeoutMs: 4000 });
    // Its centre (y≈880) is below the 844px screen, so the old centre-only check never looked.
    const coveredTel = covered.candidates.find((c) => c.kind === 'tel');
    expect(coveredTel).toMatchObject({ visible: true, covered: true }); // still on the page, just not usable on screen one
    expect(inFirstScreen(coveredTel!)).toBe(false);
    const openTel = open.candidates.find((c) => c.kind === 'tel');
    expect(openTel).toMatchObject({ visible: true, covered: false });
    expect(inFirstScreen(openTel!)).toBe(true);
  }, 30_000);
});

describe('checklist, scoring and summary', () => {
  it('good site: 8 checks with source, score, fixes, summary, tokens and spend recorded', async () => {
    const ai = fakeAi();
    const { outcome, store, record } = await audit(`http://${hosts.good}/`, okPsi, { ai });
    expect(outcome).toBe('complete');
    expect(store.checks).toHaveLength(8);
    const by = Object.fromEntries(store.checks.map((c) => [c.check_id, c]));
    expect(by['tap_to_call_first_screen']).toMatchObject({ result: 'pass', source: 'rule' });
    expect(by['short_contact_form']).toMatchObject({ result: 'pass', source: 'rule' });
    expect(by['local_business_schema']).toMatchObject({ result: 'pass', source: 'rule' });
    expect(by['booking_first_screen']).toMatchObject({ result: 'pass', source: 'rule+ai' });
    expect(by['booking_first_screen']?.evidence_selector).not.toBeNull();
    expect(record.score).toBeGreaterThan(80);
    expect(record.category_scores?.breakdown?.missing).toEqual([]);
    expect(record.summary?.split('\n\n')).toHaveLength(3);
    expect(ai.requests).toHaveLength(2);
    const img = ai.requests[0]?.messages[0]?.content;
    expect(Array.isArray(img) && img[0]?.type).toBe('image');
    expect(record.ai_input_tokens).toBe(2000);
    expect(record.ai_output_tokens).toBe(400);
    expect(record.ai_cost_usd).toBeCloseTo((2000 * 0.1 + 400 * 0.5) / 1e6, 9);
    expect(store.spend).toBeCloseTo(record.ai_cost_usd!, 9);
  }, 30_000);

  it('bad site: failing checks become ranked fixes; markers only for on-screen elements', async () => {
    const failAll = () =>
      JSON.stringify(Object.fromEntries(AI_IDS.map((id) => [id, { result: 'fail', confidence: 0.95, evidence: 'Not seen.', evidence_element_id: null }])));
    const { store } = await audit(`http://${hosts.bad}/`, okPsi, { ai: fakeAi([failAll]) });
    expect(store.fixes.length).toBeGreaterThan(5);
    expect(store.fixes[0]).toMatchObject({ rank: 1, title: 'Add a tap-to-call button at the top of the page' });
    expect(store.fixes.map((f) => f.rank)).toEqual(store.fixes.map((_, i) => i + 1));
    const form = store.checks.find((c) => c.check_id === 'short_contact_form');
    expect(form?.result).toBe('fail');
    // The 6-field form sits below the 1400px spacer, so it gets no marker on the first screen.
    expect(form?.box).toBeNull();
  }, 30_000);

  it('invalid AI JSON is retried once with the error, then accepted', async () => {
    const ai = fakeAi([() => 'Here you go: {not json', (req) => defaultReply(req)]);
    const { store, record } = await audit(`http://${hosts.good}/`, okPsi, { ai });
    expect(ai.requests[1]?.messages).toHaveLength(3);
    expect(String(ai.requests[1]?.messages[2]?.content)).toMatch(/not valid JSON/);
    expect(store.steps.get('checklist_ai')?.status).toBe('done');
    expect(record.status).toBe('complete');
  }, 30_000);

  it('AI invalid twice: AI checks unsure, rule checks still decided, audit partial', async () => {
    const ai = fakeAi([() => 'nope', () => '{"still": "wrong"}']);
    const { store, record } = await audit(`http://${hosts.good}/`, okPsi, { ai });
    expect(store.steps.get('checklist_ai')).toMatchObject({ status: 'failed', error_code: 'ai_invalid_output' });
    expect(store.checks.find((c) => c.check_id === 'single_primary_cta')).toMatchObject({ result: 'unsure', confidence: 0 });
    expect(store.checks.find((c) => c.check_id === 'tap_to_call_first_screen')?.result).toBe('pass');
    expect(record.status).toBe('partial');
  }, 30_000);

  it('daily AI budget reached: no AI calls, rules still run, summary skipped', async () => {
    const ai = fakeAi();
    const { store, record } = await audit(`http://${hosts.good}/`, okPsi, { ai, spend: 0.5, budget: 0.5 });
    expect(ai.requests).toHaveLength(0);
    expect(store.steps.get('checklist_ai')).toMatchObject({ status: 'failed', error_code: 'ai_budget_reached' });
    expect(store.steps.get('summary')?.status).toBe('skipped');
    expect(store.checks.find((c) => c.check_id === 'local_business_schema')?.result).toBe('pass');
    expect(record.summary).toBeNull();
    expect(record.score).not.toBeNull();
    expect(record.ai_cost_usd).toBe(0);
  }, 30_000);

  it('a summary with invented numbers is rejected twice and not shown', async () => {
    const fake = () => JSON.stringify({ paragraphs: ['You could get 37% more calls.', 'Second.', 'Third.'] });
    const ai = fakeAi([(req) => defaultReply(req), fake, fake]);
    const { store, record } = await audit(`http://${hosts.good}/`, okPsi, { ai });
    expect(store.steps.get('summary')).toMatchObject({ status: 'failed', error_code: 'summary_invalid' });
    expect(store.steps.get('summary')?.detail).toMatch(/37/);
    expect(record.summary).toBeNull();
    expect(record.status).toBe('partial');
  }, 30_000);

  it('an empty summary reply is retried as a fresh request; a long one is retried with the lengths', async () => {
    const long = () => JSON.stringify({ paragraphs: ['x'.repeat(700), 'b', 'c'] });
    const ai = fakeAi([(req) => defaultReply(req), () => '', long]);
    const { store } = await audit(`http://${hosts.good}/`, okPsi, { ai });
    expect(ai.requests[2]?.messages).toHaveLength(1); // fresh retry after the empty reply
    expect(String(ai.requests[2]?.messages[0]?.content)).toMatch(/previous reply was empty/);
    expect(store.steps.get('summary')?.detail).toMatch(/too long \(700, 1, 1 characters\)/);
  }, 30_000);

  it('no AI configured: audit still completes with rule checks (partial)', async () => {
    const { store, record } = await audit(`http://${hosts.good}/`, okPsi, { ai: null });
    expect(store.checks).toHaveLength(8);
    expect(store.steps.get('checklist_ai')?.error_code).toBe('ai_failed');
    expect(record.status).toBe('partial');
  }, 30_000);
});

describe('PDF export', () => {
  // Like the worker: a separate browser without the capture browser's dead proxy.
  let plain: Browser | undefined;
  const plainBrowser = async () => (plain ??= await chromium.launch({ args: ['--disable-dev-shm-usage'] }));
  afterAll(async () => { await plain?.close(); });

  it('renders after the summary, with a live token, stores report.pdf, then clears the token', async () => {
    const seen: Array<{ token: string; summary: unknown; stored: unknown; expires: unknown }> = [];
    let live: MemoryStore | undefined;
    const pdf: PdfRenderer = {
      render: async (_id, token) => {
        const rec = live!.audits.get('a1')!;
        seen.push({ token, summary: rec.summary, stored: rec.print_token, expires: rec.print_token_expires_at });
        return Buffer.from('%PDF-1.4 fake');
      },
    };
    const { record, blobs } = await audit(`http://${hosts.good}/`, okPsi, { pdf, onStore: (s) => (live = s) });
    expect(seen).toHaveLength(1);
    expect(seen[0]!.token).toMatch(/^[0-9a-f]{64}$/);
    expect(seen[0]!.stored).toBe(seen[0]!.token);
    expect(typeof seen[0]!.summary).toBe('string');
    expect(Date.parse(String(seen[0]!.expires))).toBeGreaterThan(Date.now());
    expect(record.pdf_path).toBe('u1/a1/report.pdf');
    expect(blobs.files.get('u1/a1/report.pdf')?.toString()).toBe('%PDF-1.4 fake');
    expect(record.print_token).toBeNull();
    expect(record.print_token_expires_at).toBeNull();
  }, 30_000);

  it('a failed PDF does not fail the audit', async () => {
    const { outcome, record, blobs } = await audit(`http://${hosts.good}/`, okPsi, { pdf: { render: async () => { throw new Error('print page down'); } } });
    expect(outcome).toBe('complete');
    expect(record.pdf_path ?? null).toBeNull();
    expect(blobs.files.has('u1/a1/report.pdf')).toBe(false);
    expect(record.print_token).toBeNull();
  }, 30_000);

  it('real render: opens the print page with the token and returns an A4 PDF', async () => {
    let gotUrl = '';
    const host = await serve((req, res) => {
      gotUrl = req.url ?? '';
      res.writeHead(200, { 'content-type': 'text/html' }).end('<!doctype html><html><body><div data-print-ready="true"><h1>Second Look</h1><p>Score 72/100</p></div></body></html>');
    });
    const renderer = createPdfRenderer({ siteUrl: `http://${host}/`, getBrowser: plainBrowser });
    const buf = await renderer.render('a1', 'f'.repeat(64));
    expect(gotUrl).toBe(`/audits/a1/print?t=${'f'.repeat(64)}`);
    expect(buf.subarray(0, 4).toString()).toBe('%PDF');
  }, 30_000);

  it('real render: the print page reporting an error throws', async () => {
    const host = await serve((_req, res) => {
      res.writeHead(200, { 'content-type': 'text/html' }).end('<!doctype html><html><body><div data-print-error="true">Not available</div></body></html>');
    });
    const renderer = createPdfRenderer({ siteUrl: `http://${host}`, getBrowser: plainBrowser });
    await expect(renderer.render('a1', 'f'.repeat(64))).rejects.toThrow(/could not load/);
  }, 30_000);
});
