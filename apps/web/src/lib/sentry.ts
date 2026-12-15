import { scrubText } from '@second-look/shared';

declare const __SENTRY_DSN__: string;
declare const __RELEASE__: string;

/**
 * Error reporting. Off unless SENTRY_DSN was set at build time. Errors only: no tracing, no
 * session replay. Loaded after the page is idle so it never slows the first paint.
 * Nothing personal is sent: no IP or user, and URLs/messages go through scrubText.
 */
export function startErrorReporting(): void {
  if (!__SENTRY_DSN__ || typeof window === 'undefined') return;
  const go = () =>
    void import('./sentry-init.ts').then(({ init }) => {
      init({
        dsn: __SENTRY_DSN__,
        release: __RELEASE__ || undefined,
        environment: window.location.hostname === 'localhost' ? 'development' : 'production',
        // Nothing about the person: no user, IP, cookies, headers, bodies or query strings.
        dataCollection: { userInfo: false, cookies: false, httpHeaders: false, httpBodies: [], urlQueryParams: false },
        tracesSampleRate: 0,
        beforeSend(event) {
          delete event.user;
          if (event.request) {
            if (event.request.url) event.request.url = scrubText(event.request.url);
            delete event.request.cookies;
            delete event.request.headers;
            delete event.request.query_string;
          }
          if (event.message) event.message = scrubText(event.message);
          for (const ex of event.exception?.values ?? []) if (ex.value) ex.value = scrubText(ex.value);
          return event;
        },
        beforeBreadcrumb(b) {
          if (b.message) b.message = scrubText(b.message);
          if (b.data) for (const k of ['url', 'from', 'to']) if (typeof b.data[k] === 'string') b.data[k] = scrubText(b.data[k] as string);
          return b;
        },
      });
    });
  if ('requestIdleCallback' in window) window.requestIdleCallback(go, { timeout: 4000 });
  else setTimeout(go, 2000);
}
