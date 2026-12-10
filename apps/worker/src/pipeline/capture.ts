/**
 * Fetch step: open the page in Chromium with every request proxied through
 * safeFetch, take screenshots, and collect candidate elements with their
 * real bounding boxes (the only source of marker coordinates).
 */
import type { Browser, BrowserContext, Route } from 'playwright';
import { Candidate, DESKTOP_VIEWPORT, MAX_PAGE_BYTES, MAX_REDIRECTS, MOBILE_VIEWPORT, NAV_TIMEOUT_MS } from '@second-look/shared';
import { z } from 'zod';
import { FetchError, type SafeFetch } from '../net/safeFetch.ts';

/** Cap on everything the page loads, to protect the worker. The 10 MB limit applies to the HTML document itself. */
const TOTAL_PAGE_BUDGET_BYTES = 40 * 1024 * 1024;
const SUBRESOURCE_TIMEOUT_MS = 15_000;
const SETTLE_MS = 1_500;

export interface Capture {
  finalUrl: string;
  status: number;
  html: string;
  visibleText: string;
  firstScreenPng: Buffer;
  fullPageJpeg: Buffer;
  desktopPng: Buffer | null;
  candidates: Candidate[];
  pageHeight: number;
  /** Sub-resources the page asked for that we couldn't load (first 50), for diagnosis. */
  failedResources: Array<{ url: string; reason: string }>;
}

/** Launch flags: a dead proxy with no loopback bypass, so the browser has no network of its own. */
export const BROWSER_ARGS = [
  '--disable-dev-shm-usage',
  '--disable-background-networking',
  '--dns-prefetch-disable',
  '--proxy-server=http://127.0.0.1:9',
  '--proxy-bypass-list=<-loopback>',
] as const;

/* ---------- Politeness: per-host concurrency limit + retry on 429/503 ---------- */

// Politeness limits. Defaults suit most sites; the env overrides exist to tune against hosts that rate-limit
// bursts of page files (several Portuguese WordPress hosts answer 429 to the stylesheet burst).
const intEnv = (name: string, fallback: number, min: number, max: number): number => {
  const n = Number(process.env[name]);
  return Number.isInteger(n) && n >= min && n <= max ? n : fallback;
};
export const MAX_CONCURRENT_PER_HOST = intEnv('CAPTURE_HOST_CONCURRENCY', 4, 1, 8);
const MAX_RETRIES_ON_THROTTLE = intEnv('CAPTURE_THROTTLE_RETRIES', 2, 0, 5);
const MAX_RETRY_WAIT_MS = intEnv('CAPTURE_RETRY_MAX_MS', 3_000, 0, 15_000);

class HostLimiter {
  private active = new Map<string, number>();
  private waiting = new Map<string, Array<() => void>>();
  async run<T>(host: string, fn: () => Promise<T>): Promise<T> {
    if ((this.active.get(host) ?? 0) >= MAX_CONCURRENT_PER_HOST) {
      await new Promise<void>((resolve) => {
        const q = this.waiting.get(host) ?? [];
        q.push(resolve);
        this.waiting.set(host, q);
      });
    }
    this.active.set(host, (this.active.get(host) ?? 0) + 1);
    try {
      return await fn();
    } finally {
      this.active.set(host, (this.active.get(host) ?? 1) - 1);
      this.waiting.get(host)?.shift()?.();
    }
  }
}

function retryAfterMs(header: string | undefined, attempt: number): number {
  const secs = Number(header);
  const ms = Number.isFinite(secs) && secs >= 0 ? secs * 1000 : 500 * 2 ** attempt;
  return Math.min(ms, MAX_RETRY_WAIT_MS);
}

/**
 * Fetch like a well-behaved browser: at most MAX_CONCURRENT_PER_HOST requests in flight
 * per host, and back off and retry when the server says 429/503 (honouring Retry-After).
 * One limiter per capture.
 */
function makePoliteFetch() {
  const limiter = new HostLimiter();
  return async (sf: SafeFetch, url: string, opts: Parameters<SafeFetch>[1]) => {
    const host = new URL(url).host;
    for (let attempt = 0; ; attempt++) {
      const res = await limiter.run(host, () => sf(url, opts));
      if ((res.status === 429 || res.status === 503) && attempt < MAX_RETRIES_ON_THROTTLE) {
        await new Promise((r) => setTimeout(r, retryAfterMs(res.headers['retry-after'], attempt)));
        continue;
      }
      return res;
    }
  };
}

export interface CaptureDeps {
  safeFetch: SafeFetch;
  userAgent: string;
  signal?: AbortSignal;
  navTimeoutMs?: number;
}

const FORWARDED_HEADERS = ['accept', 'accept-language', 'range', 'referer'];

async function guardedContext(
  browser: Browser,
  safeFetch: SafeFetch,
  userAgent: string,
  mobile: boolean,
  signal: AbortSignal | undefined,
  navTimeoutMs: number,
): Promise<{
  context: BrowserContext;
  mainError: () => FetchError | null;
  takeRedirect: () => string | null;
  failedResources: () => Array<{ url: string; reason: string }>;
}> {
  const context = await browser.newContext({
    viewport: mobile ? MOBILE_VIEWPORT : DESKTOP_VIEWPORT,
    isMobile: mobile,
    hasTouch: mobile,
    deviceScaleFactor: mobile ? 2 : 1,
    userAgent,
    serviceWorkers: 'block',
    acceptDownloads: false,
    locale: 'en-GB',
  });
  let mainError: FetchError | null = null;
  let pendingRedirect: string | null = null;
  let budget = TOTAL_PAGE_BUDGET_BYTES;
  const politeFetch = makePoliteFetch();
  const failed: Array<{ url: string; reason: string }> = [];

  await context.route('**/*', async (route: Route) => {
    const req = route.request();
    if (req.method() !== 'GET') return route.abort('blockedbyclient');
    const isMainDoc = req.isNavigationRequest() && req.frame().parentFrame() === null;
    const headers: Record<string, string> = {};
    for (const h of FORWARDED_HEADERS) {
      const v = req.headers()[h];
      if (v) headers[h] = v;
    }
    try {
      const res = await politeFetch(safeFetch, req.url(), {
        userAgent,
        headers,
        // Chromium does NOT send redirect hops of a fulfilled response back through route(),
        // so the browser must never see a 3xx. Main document: we hand the hop back to
        // capturePage, which navigates to it (through this handler again). Sub-resources:
        // safeFetch follows and re-validates every hop itself.
        maxRedirects: isMainDoc ? 0 : MAX_REDIRECTS,
        timeoutMs: isMainDoc ? navTimeoutMs : SUBRESOURCE_TIMEOUT_MS,
        maxBytes: isMainDoc ? MAX_PAGE_BYTES : Math.max(budget, 0),
        signal,
      });
      budget -= res.body.length;
      if (!isMainDoc && res.status >= 400 && failed.length < 50) {
        failed.push({ url: req.url().slice(0, 200), reason: `HTTP ${res.status} (${res.headers['content-type'] ?? 'no content-type'})` });
      }
      const location = res.headers['location'];
      if (isMainDoc && res.status >= 300 && res.status < 400 && location) {
        pendingRedirect = new URL(location, req.url()).toString();
        return route.fulfill({ status: 200, contentType: 'text/html', body: '' });
      }
      const out = { ...res.headers };
      delete out['content-encoding'];
      delete out['transfer-encoding'];
      delete out['content-length'];
      return route.fulfill({ status: res.status, headers: out, body: res.body });
    } catch (e) {
      if (isMainDoc) mainError = e instanceof FetchError ? e : new FetchError('fetch_failed', String(e));
      else if (failed.length < 50) failed.push({ url: req.url().slice(0, 200), reason: e instanceof FetchError ? `${e.code}: ${e.message}` : String(e) });
      return route.abort(e instanceof FetchError && e.code === 'fetch_timeout' ? 'timedout' : 'blockedbyclient');
    }
  });
  // WebSockets would bypass route(); refuse them outright.
  await context.routeWebSocket(/.*/, (ws) => ws.close());
  return {
    context,
    mainError: () => mainError,
    failedResources: () => failed,
    takeRedirect: () => {
      const r = pendingRedirect;
      pendingRedirect = null;
      return r;
    },
  };
}

export async function capturePage(
  browser: Browser,
  url: string,
  deps: CaptureDeps,
): Promise<Capture> {
  const navTimeoutMs = deps.navTimeoutMs ?? NAV_TIMEOUT_MS;
  const { context, mainError, takeRedirect, failedResources } = await guardedContext(
    browser,
    deps.safeFetch,
    deps.userAgent,
    true,
    deps.signal,
    navTimeoutMs,
  );
  try {
    const page = await context.newPage();
    // Anything the browser itself reports as failed (including requests that never reached our handler).
    page.on('requestfailed', (r) => {
      if (failedResources().length < 50) failedResources().push({ url: r.url().slice(0, 200), reason: `browser: ${r.failure()?.errorText ?? 'failed'}` });
    });
    const onAbort = () => void context.close();
    deps.signal?.addEventListener('abort', onAbort, { once: true });

    let response;
    let target = url;
    for (let hops = 0; ; hops++) {
      try {
        response = await page.goto(target, { waitUntil: 'load', timeout: navTimeoutMs });
      } catch (e) {
        const known = mainError();
        if (known) throw known;
        if (e instanceof Error && /Timeout/i.test(e.message)) throw new FetchError('fetch_timeout', e.message);
        throw new FetchError('fetch_failed', e instanceof Error ? e.message : String(e));
      }
      const known = mainError();
      if (known) throw known;
      const next = takeRedirect();
      if (next === null) break;
      if (hops >= MAX_REDIRECTS) throw new FetchError('too_many_redirects', `More than ${MAX_REDIRECTS} redirects`);
      target = next;
    }
    if (!response) throw new FetchError('fetch_failed', 'No response');
    const status = response.status();
    if (status >= 400) throw new FetchError('http_error', `The page returned HTTP ${status}`);

    await page.waitForLoadState('networkidle', { timeout: 5_000 }).catch(() => undefined);
    // Let entrance animations (typed headings, fades) settle before we capture.
    await page.waitForTimeout(SETTLE_MS);
    // Cookie banners hide the first screen. Hide them on our side only: nothing is clicked or accepted.
    const hiddenBanners = Number(await page.evaluate(inPage(hideCookieBannersInPage)));
    if (hiddenBanners > 0) await page.waitForTimeout(200);

    const firstScreenPng = await page.screenshot({ type: 'png' });
    const pageHeight = await page.evaluate(() => document.documentElement.scrollHeight);
    const fullPageJpeg = await page.screenshot({
      type: 'jpeg',
      quality: 70,
      fullPage: pageHeight <= 12_000,
      clip: pageHeight > 12_000 ? { x: 0, y: 0, width: MOBILE_VIEWPORT.width, height: 12_000 } : undefined,
    });
    const html = await page.content();
    const visibleText = await page.evaluate(() => document.body?.innerText ?? '');
    const rawCandidates: unknown = await page.evaluate(IN_PAGE_COLLECTOR);
    const candidates = z.array(Candidate).parse(rawCandidates);
    const finalUrl = page.url();
    deps.signal?.removeEventListener('abort', onAbort);

    const desktopPng = await captureDesktop(browser, finalUrl, deps).catch(() => null);

    return { finalUrl, status, html, visibleText, firstScreenPng, fullPageJpeg, desktopPng, candidates, pageHeight, failedResources: failedResources() };
  } finally {
    await context.close().catch(() => undefined);
  }
}

async function captureDesktop(browser: Browser, url: string, deps: CaptureDeps): Promise<Buffer> {
  const navTimeoutMs = deps.navTimeoutMs ?? NAV_TIMEOUT_MS;
  const { context } = await guardedContext(browser, deps.safeFetch, deps.userAgent, false, deps.signal, navTimeoutMs);
  try {
    const page = await context.newPage();
    await page.goto(url, { waitUntil: 'load', timeout: navTimeoutMs });
    return await page.screenshot({ type: 'png' });
  } finally {
    await context.close().catch(() => undefined);
  }
}

/**
 * The collector is sent to the page as source text. Transpilers like tsx/esbuild
 * (keepNames) inject calls to a `__name` helper that only exists in Node, so the
 * page would throw "__name is not defined". Defining a no-op `__name` in the same
 * scope makes the serialized function work however it was compiled.
 */
export function inPage(fn: () => unknown): string {
  return `(() => {
  const __name = (fn) => fn;
  return (${fn.toString()})();
})()`;
}
export const IN_PAGE_COLLECTOR = inPage(collectCandidatesInPage);

/**
 * Runs inside the page. Hides consent/cookie banners (known CMP containers, plus any
 * fixed or sticky element that talks about cookies and has buttons). Returns how many were hidden.
 */
export function hideCookieBannersInPage(): number {
  const KNOWN = [
    '#onetrust-consent-sdk', '#onetrust-banner-sdk', '#CybotCookiebotDialog', '#usercentrics-root', '#cookie-law-info-bar',
    '.cky-consent-container', '#cmplz-cookiebanner-container', '.cc-window', '.cookie-notice-container', '#cookie-notice',
    '.qc-cmp2-container', '#didomi-host', '#iubenda-cs-banner', '.cmplz-cookiebanner', '#moove_gdpr_cookie_info_bar',
  ];
  const COOKIE_WORDS = /cookie|consent|consentimento|rgpd|gdpr|privacidade/i;
  const hidden = new Set<Element>();
  for (const sel of KNOWN) document.querySelectorAll(sel).forEach((el) => hidden.add(el));
  document.querySelectorAll('body *').forEach((el) => {
    const st = getComputedStyle(el);
    if (st.position !== 'fixed' && st.position !== 'sticky') return;
    const text = (el as HTMLElement).innerText || '';
    if (text.length > 0 && text.length < 3000 && COOKIE_WORDS.test(text) && el.querySelector('button, a[role="button"], [class*="btn"]')) hidden.add(el);
  });
  hidden.forEach((el) => (el as HTMLElement).style.setProperty('display', 'none', 'important'));
  // Some banners lock scrolling or add a dark overlay class to <body>.
  if (hidden.size > 0) {
    document.documentElement.style.setProperty('overflow', 'visible', 'important');
    document.body.style.setProperty('overflow', 'visible', 'important');
  }
  return hidden.size;
}

/**
 * Runs inside the page. Must be self-contained (no closures).
 * Returns candidate elements with absolute page coordinates.
 */
export function collectCandidatesInPage(): unknown[] {
  const ACTION_WORDS =
    /\b(book|booking|appointment|schedule|quote|estimate|contact|enquir|inquir|get in touch|call us|reserve|reservation|marcar|marca[cç][aã]o|agendar|agendamento|reservar|reserva|or[cç]amento|contacto|contactar|contacte|fale connosco|ligue)/i;
  // Words must start a word: "removebg-preview.png" and "operating-hours" are not review widgets.
  const REVIEW_HINT = /(?<![a-z])(?:reviews?|ratings?|testimonials?|trustpilot|elfsight|feefo|yotpo|stars?\b|avalia)/i;
  const MAX = 40;
  const out: Array<Record<string, unknown>> = [];
  let n = 0;

  const selectorFor = (el: Element): string => {
    if (el.id && /^[A-Za-z][\w-]*$/.test(el.id)) return `#${el.id}`;
    const parts: string[] = [];
    let cur: Element | null = el;
    while (cur && cur !== document.documentElement && parts.length < 6) {
      const tag = cur.tagName.toLowerCase();
      const parent: Element | null = cur.parentElement;
      const sibs = parent ? Array.from(parent.children).filter((c) => c.tagName === cur!.tagName) : [];
      parts.unshift(sibs.length > 1 ? `${tag}:nth-of-type(${sibs.indexOf(cur) + 1})` : tag);
      cur = parent;
    }
    return parts.join(' > ');
  };
  // An inline link wrapped around a block or floated icon (<a href="tel:"><span class="icon">…</span></a>) has a
  // 0×0 box of its own even though the icon is plainly visible. Fall back to the union of its rendered descendants.
  const boxOf = (el: Element): { left: number; top: number; right: number; bottom: number; width: number; height: number } => {
    const r = el.getBoundingClientRect();
    if (r.width >= 1 && r.height >= 1) return r;
    let left = Infinity, top = Infinity, right = -Infinity, bottom = -Infinity;
    el.querySelectorAll('*').forEach((d) => {
      const dr = d.getBoundingClientRect();
      if (dr.width < 1 || dr.height < 1) return;
      const ds = getComputedStyle(d);
      if (ds.display === 'none' || ds.visibility === 'hidden') return;
      left = Math.min(left, dr.left); top = Math.min(top, dr.top);
      right = Math.max(right, dr.right); bottom = Math.max(bottom, dr.bottom);
    });
    if (!Number.isFinite(left)) return r;
    return { left, top, right, bottom, width: right - left, height: bottom - top };
  };
  const isVisible = (el: Element): boolean => {
    const r = boxOf(el);
    if (r.width < 1 || r.height < 1) return false;
    const s = getComputedStyle(el);
    if (s.visibility === 'hidden' || s.display === 'none' || Number(s.opacity) <= 0.05) return false;
    // Closed menus are often faded out on an ancestor.
    for (let a = el.parentElement, i = 0; a && i < 12; a = a.parentElement, i++) {
      if (Number(getComputedStyle(a).opacity) <= 0.05) return false;
    }
    return true;
  };
  // On the first screen but something else (overlay, sticky bar) sits over it. Sample a grid over the part that is
  // on screen, not the centre alone: an element that runs below the fold has its centre off-screen.
  const isCovered = (el: Element): boolean => {
    const r = boxOf(el);
    const x1 = Math.max(r.left, 0);
    const x2 = Math.min(r.right, window.innerWidth);
    const y1 = Math.max(r.top, 0);
    const y2 = Math.min(r.bottom, window.innerHeight);
    if (!(x2 > x1 && y2 > y1)) return false;
    for (const fx of [0.2, 0.5, 0.8]) {
      for (const fy of [0.2, 0.5, 0.8]) {
        const hit = document.elementFromPoint(x1 + (x2 - x1) * fx, y1 + (y2 - y1) * fy);
        if (hit && (hit === el || el.contains(hit) || hit.contains(el))) return false;
      }
    }
    return true;
  };
  const push = (el: Element, kind: string, extra: Record<string, unknown> = {}) => {
    if (out.length >= MAX) return;
    const r = boxOf(el);
    n += 1;
    out.push({
      id: `c${n}`,
      kind,
      text: ((el as HTMLElement).innerText || el.getAttribute('aria-label') || el.getAttribute('href') || '').trim().slice(0, 200),
      selector: selectorFor(el),
      rect: { x: r.left + window.scrollX, y: r.top + window.scrollY, width: r.width, height: r.height },
      visible: isVisible(el),
      covered: isCovered(el),
      ...extra,
    });
  };

  document.querySelectorAll('a[href^="tel:"]').forEach((el) => push(el, 'tel'));
  document.querySelectorAll('a, button, [role="button"], input[type="submit"]').forEach((el) => {
    if (el.matches('a[href^="tel:"]')) return;
    const label = `${(el as HTMLElement).innerText || ''} ${el.getAttribute('aria-label') || ''} ${(el as HTMLInputElement).value || ''}`;
    if (!ACTION_WORDS.test(label)) return;
    push(el, /contact|contacto|contact[ae]r|fale|enquir|inquir|get in touch/i.test(label) ? 'contact' : 'booking');
  });
  document.querySelectorAll('form').forEach((form) => {
    const fields = Array.from(form.querySelectorAll('input, textarea, select')).filter((f) => {
      const type = (f.getAttribute('type') || '').toLowerCase();
      return !['hidden', 'submit', 'button', 'reset', 'image'].includes(type) && isVisible(f);
    });
    push(form, 'form', { fieldCount: fields.length });
  });
  document.querySelectorAll('[class], [id], iframe').forEach((el) => {
    const hint = `${el.getAttribute('class') || ''} ${el.id || ''} ${el.getAttribute('src') || ''}`;
    if (REVIEW_HINT.test(hint) && isVisible(el) && !el.closest('[data-sl-review]')) {
      el.setAttribute('data-sl-review', '');
      push(el, 'review_widget');
    }
  });
  document.querySelectorAll('script[type="application/ld+json"]').forEach((el) => push(el, 'jsonld'));
  return out;
}
