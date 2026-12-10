import { describe, expect, it } from 'vitest';
import { handleSharedReport, type SharedReportDeps } from '../../supabase/functions/shared-report/handler.ts';

const token = 'f'.repeat(64);
const report = {
  audit: { id: 'a1', input_url: 'https://x.example/', screenshot_path: 'user-uuid/a1/mobile-first-screen.png', pdf_path: 'user-uuid/a1/report.pdf' },
  steps: [],
  checks: [],
  fixes: [],
};
function deps(found = true): SharedReportDeps & { loaded: string[] } {
  const loaded: string[] = [];
  return {
    loaded,
    allowedOrigin: 'https://secondlook.test',
    load: async (t) => {
      loaded.push(t);
      return found ? structuredClone(report) : null;
    },
    sign: async (p) => `https://signed.test/${p}`,
  };
}
const post = (body: unknown) => new Request('https://fn.test/shared-report', { method: 'POST', body: typeof body === 'string' ? body : JSON.stringify(body) });

describe('shared-report', () => {
  it('returns the report with a signed screenshot URL and no storage paths', async () => {
    const res = await handleSharedReport(post({ token }), deps());
    expect(res.status).toBe(200);
    expect(res.headers.get('x-robots-tag')).toBe('noindex');
    const body = await res.json();
    expect(body.screenshotUrl).toBe('https://signed.test/user-uuid/a1/mobile-first-screen.png');
    expect(body.report.audit.id).toBe('a1');
    expect(JSON.stringify(body.report)).not.toContain('user-uuid');
  });
  it('rejects malformed tokens without touching the database', async () => {
    const d = deps();
    for (const b of [{ token: 'short' }, { token: 'x'.repeat(40) + '/' }, {}, '{']) expect((await handleSharedReport(post(b), d)).status).toBe(404);
    expect(d.loaded).toEqual([]);
  });
  it('an unknown token is a 404', async () => {
    expect((await handleSharedReport(post({ token }), deps(false))).status).toBe(404);
  });
});
