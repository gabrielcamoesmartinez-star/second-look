import { describe, expect, it, vi } from 'vitest';

const captured: Array<{ msg: string; tags: Record<string, string>; extras: Record<string, unknown> }> = [];
vi.mock('@sentry/node', () => ({
  init: vi.fn(),
  flush: vi.fn(),
  captureException: vi.fn(),
  captureMessage: vi.fn(),
  withScope: (fn: (s: unknown) => void) => {
    const tags: Record<string, string> = {};
    let extras: Record<string, unknown> = {};
    fn({ setTag: (k: string, v: string) => (tags[k] = v), setExtras: (e: Record<string, unknown>) => (extras = e) });
    captured.push({ msg: '', tags, extras });
  },
}));

const { withSentry } = await import('../src/sentry.ts');
const { createLogger } = await import('../src/log.ts');
const Sentry = await import('@sentry/node');

describe('worker error reporting', () => {
  it('error() logs and reports, tagged with the audit and scrubbed', () => {
    const lines: string[] = [];
    const log = withSentry(createLogger({}, (l) => lines.push(l)), { worker_id: 'w1' }).child({ audit_id: 'a1' });
    log.info('fine');
    log.error('job crashed', { err: 'token https://x/r/0a4f06bcb61f46c88be3445ac764302abebf9fbc9ea84ff891752aaa0f33b4ea by me@x.pt' });
    expect(lines).toHaveLength(2);
    expect(Sentry.captureMessage).toHaveBeenCalledTimes(1);
    expect(Sentry.captureMessage).toHaveBeenCalledWith('job crashed', 'error');
    const last = captured.at(-1)!;
    expect(last.tags).toEqual({ audit_id: 'a1', worker_id: 'w1' });
    expect(String(last.extras['err'])).not.toMatch(/0a4f06bc|me@x\.pt/);
  });
});
