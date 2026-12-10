import { describe, expect, it } from 'vitest';
import { handleCancelAudit, type CancelAuditDeps } from '../../supabase/functions/cancel-audit/handler.ts';

const id = '11111111-1111-4111-8111-111111111111';
function deps(outcome = 'cancelled'): CancelAuditDeps & { calls: unknown[] } {
  const calls: unknown[] = [];
  return {
    calls,
    allowedOrigin: 'https://secondlook.test',
    getUserId: async (jwt) => (jwt === 'good' ? 'user-1' : null),
    cancel: async (a) => {
      calls.push(a);
      return outcome;
    },
  };
}
const post = (body: unknown, auth = 'Bearer good') =>
  new Request('https://fn.test/cancel-audit', { method: 'POST', headers: { authorization: auth }, body: typeof body === 'string' ? body : JSON.stringify(body) });

describe('cancel-audit', () => {
  it('needs a signed-in user', async () => {
    expect((await handleCancelAudit(post({ auditId: id }, ''), deps())).status).toBe(401);
  });
  it('cancels the caller’s audit with their own user id', async () => {
    const d = deps();
    const res = await handleCancelAudit(post({ auditId: id }), d);
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ ok: true });
    expect(d.calls).toEqual([{ auditId: id, userId: 'user-1' }]);
  });
  it('reports a finished audit and hides other users’ audits as not found', async () => {
    expect((await handleCancelAudit(post({ auditId: id }), deps('not_running'))).status).toBe(409);
    expect((await handleCancelAudit(post({ auditId: id }), deps('not_found'))).status).toBe(404);
  });
  it('rejects a bad body without calling the database', async () => {
    const d = deps();
    expect((await handleCancelAudit(post({ auditId: 'nope' }), d)).status).toBe(400);
    expect((await handleCancelAudit(post('{'), d)).status).toBe(400);
    expect(d.calls).toEqual([]);
  });
  it('answers CORS preflight', async () => {
    const res = await handleCancelAudit(new Request('https://fn.test/cancel-audit', { method: 'OPTIONS' }), deps());
    expect(res.status).toBe(204);
    expect(res.headers.get('access-control-allow-origin')).toBe('https://secondlook.test');
  });
});
