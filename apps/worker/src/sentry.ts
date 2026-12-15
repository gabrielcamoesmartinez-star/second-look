import * as Sentry from '@sentry/node';
import { scrubText } from '@second-look/shared';
import type { Logger } from './ports.ts';

/**
 * Error reporting for the worker. Off unless SENTRY_DSN is set. Errors only (no tracing), and no
 * personal or page data: no user, headers or bodies, and no AI prompts or replies.
 */
export function initSentry(dsn: string | undefined, release: string): boolean {
  if (!dsn) return false;
  Sentry.init({
    dsn,
    release,
    environment: 'production',
    tracesSampleRate: 0,
    dataCollection: {
      userInfo: false,
      cookies: false,
      httpHeaders: false,
      httpBodies: [],
      urlQueryParams: false,
      genAI: { inputs: false, outputs: false },
      stackFrameVariables: false,
    },
    beforeSend(event) {
      delete event.user;
      delete event.request;
      if (event.message) event.message = scrubText(event.message);
      for (const ex of event.exception?.values ?? []) if (ex.value) ex.value = scrubText(ex.value);
      return event;
    },
    beforeBreadcrumb(b) {
      if (b.message) b.message = scrubText(b.message);
      if (b.data && typeof b.data['url'] === 'string') b.data['url'] = scrubText(b.data['url']);
      return b;
    },
  });
  return true;
}

/** A logger whose error() also goes to Sentry, tagged with the bound audit_id and worker_id. */
export function withSentry(log: Logger, base: Record<string, unknown> = {}): Logger {
  return {
    info: log.info,
    warn: log.warn,
    error(msg, fields) {
      log.error(msg, fields);
      const all = { ...base, ...fields };
      Sentry.withScope((scope) => {
        for (const k of ['audit_id', 'worker_id', 'step']) if (typeof all[k] === 'string') scope.setTag(k, all[k] as string);
        scope.setExtras(Object.fromEntries(Object.entries(fields ?? {}).map(([k, v]) => [k, typeof v === 'string' ? scrubText(v).slice(0, 2000) : v])));
        Sentry.captureMessage(scrubText(msg), 'error');
      });
    },
    child: (f) => withSentry(log.child(f), { ...base, ...f }),
  };
}

export function captureCrash(err: unknown, auditId: string): void {
  Sentry.withScope((scope) => {
    scope.setTag('audit_id', auditId);
    Sentry.captureException(err);
  });
}

export const flushSentry = (ms = 2000) => Sentry.flush(ms);
