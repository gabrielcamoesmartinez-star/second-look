import { describe, expect, it } from 'vitest';
import { handleDeleteAccount, type DeleteAccountDeps } from '../../supabase/functions/delete-account/handler.ts';

function deps(o: { active?: boolean; filesFail?: boolean } = {}): DeleteAccountDeps & { calls: string[] } {
  const calls: string[] = [];
  return {
    calls,
    allowedOrigin: 'https://secondlook.test',
    getUserId: async (jwt) => (jwt === 'good' ? 'user-1' : null),
    hasActiveAudit: async () => o.active ?? false,
    removeFiles: async (u) => {
      calls.push(`files:${u}`);
      if (o.filesFail) throw new Error('storage down');
      return 6;
    },
    deleteUser: async (u) => void calls.push(`user:${u}`),
  };
}
const post = (body: unknown, auth = 'Bearer good') =>
  new Request('https://fn.test/delete-account', { method: 'POST', headers: { authorization: auth }, body: JSON.stringify(body) });

describe('delete-account', () => {
  it('needs a signed-in user and the typed confirmation', async () => {
    const d = deps();
    expect((await handleDeleteAccount(post({ confirm: 'DELETE' }, ''), d)).status).toBe(401);
    expect((await handleDeleteAccount(post({ confirm: 'delete' }), d)).status).toBe(400);
    expect((await handleDeleteAccount(post({}), d)).status).toBe(400);
    expect(d.calls).toEqual([]);
  });
  it('deletes the files first, then the user (only the caller)', async () => {
    const d = deps();
    const res = await handleDeleteAccount(post({ confirm: 'DELETE' }), d);
    expect(res.status).toBe(200);
    expect(d.calls).toEqual(['files:user-1', 'user:user-1']);
  });
  it('refuses while an audit is running', async () => {
    const d = deps({ active: true });
    const res = await handleDeleteAccount(post({ confirm: 'DELETE' }), d);
    expect(res.status).toBe(409);
    expect(((await res.json()) as { code: string }).code).toBe('audit_running');
    expect(d.calls).toEqual([]);
  });
  it('keeps the account if the files cannot be deleted', async () => {
    const d = deps({ filesFail: true });
    expect((await handleDeleteAccount(post({ confirm: 'DELETE' }), d)).status).toBe(500);
    expect(d.calls).toEqual(['files:user-1']);
  });
});
