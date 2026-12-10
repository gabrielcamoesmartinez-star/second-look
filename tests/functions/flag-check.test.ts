import { describe, expect, it } from 'vitest';
import { handleFlagCheck, type FlagCheckDeps } from '../../supabase/functions/flag-check/handler.ts';

const id = '11111111-1111-4111-8111-111111111111';
function deps(outcome = 'flagged'): FlagCheckDeps & { calls: unknown[] } {
  const calls: unknown[] = [];
  return {
    calls,
    allowedOrigin: 'https://secondlook.test',
    getUserId: async (jwt) => (jwt === 'good' ? 'user-1' : null),
    flag: async (a) => {
      calls.push(a);
      return outcome;
    },
  };
}
const post = (body: unknown, auth = 'Bearer good') =>
  new Request('https://fn.test/flag-check', { method: 'POST', headers: { authorization: auth }, body: JSON.stringify(body) });

describe('flag-check', () => {
  it('needs a signed-in user', async () => {
    expect((await handleFlagCheck(post({ checkResultId: id }, ''), deps())).status).toBe(401);
  });
  it('flags with the caller’s id and the note; removing works too', async () => {
    const d = deps();
    expect((await handleFlagCheck(post({ checkResultId: id, note: 'Wrong: class timetable' }), d)).status).toBe(200);
    expect((await handleFlagCheck(post({ checkResultId: id, remove: true }), d)).status).toBe(200);
    expect(d.calls).toEqual([
      { checkResultId: id, userId: 'user-1', note: 'Wrong: class timetable', remove: false },
      { checkResultId: id, userId: 'user-1', note: null, remove: true },
    ]);
  });
  it('someone else’s check is not found; a too-long note is rejected', async () => {
    expect((await handleFlagCheck(post({ checkResultId: id }), deps('not_found'))).status).toBe(404);
    const d = deps();
    expect((await handleFlagCheck(post({ checkResultId: id, note: 'x'.repeat(1001) }), d)).status).toBe(400);
    expect(d.calls).toEqual([]);
  });
});
