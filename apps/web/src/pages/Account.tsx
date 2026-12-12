import { useEffect, useState, type FormEvent } from 'react';
import { Link, useNavigate } from 'react-router';
import { deleteAccount } from '../lib/api.ts';
import { ACCOUNT_DELETED_KEY, useAuth } from '../lib/auth.tsx';
import { supabase } from '../lib/supabase.ts';
import { RETENTION_DAYS } from '@second-look/shared';

export function Account() {
  const { session } = useAuth();
  const navigate = useNavigate();
  const [confirm, setConfirm] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const ready = confirm === 'DELETE';

  async function onSubmit(e: FormEvent) {
    e.preventDefault();
    if (!ready || busy) return;
    setBusy(true);
    setError(null);
    const res = await deleteAccount();
    if (!res.ok) {
      setError(res.message);
      setBusy(false);
      return;
    }
    // The sign-in guard reads this flag and sends us to the "deleted" page, whichever
    // happens first: the navigation below or the sign-out.
    try {
      sessionStorage.setItem(ACCOUNT_DELETED_KEY, '1');
    } catch {
      /* storage blocked: the navigation below still usually wins */
    }
    navigate('/account-deleted', { replace: true });
    // The user no longer exists, so only clear the session in this browser.
    await supabase.auth.signOut({ scope: 'local' });
  }

  return (
    <main className="mx-auto max-w-2xl p-6">
      <h1 className="text-3xl font-medium tracking-tight">Account</h1>
      <p className="mt-2 text-muted">Signed in as <span className="text-white">{session?.user.email}</span></p>
      <p className="mt-4 text-sm text-muted">Audits and their screenshots are deleted automatically {RETENTION_DAYS} days after they were run.</p>

      <section className="mt-10 rounded border border-fail/40 p-4" aria-labelledby="delete-heading">
        <h2 id="delete-heading" className="text-lg font-medium">Delete account</h2>
        <p className="mt-2 text-sm text-muted">
          This deletes your account, every audit, report, screenshot, PDF, share link and flag. It can't be undone. Share links you sent stop working.
        </p>
        <form onSubmit={(e) => void onSubmit(e)} className="mt-4" noValidate>
          <label htmlFor="confirm" className="block text-sm text-muted">Type DELETE to confirm</label>
          <div className="mt-2 flex flex-wrap gap-2">
            <input
              id="confirm"
              value={confirm}
              onChange={(e) => setConfirm(e.target.value)}
              autoComplete="off"
              spellCheck={false}
              className="min-w-0 flex-1 rounded border border-line bg-black px-3 py-2 font-mono"
              aria-describedby={error ? 'delete-error' : undefined}
            />
            <button type="submit" disabled={!ready || busy} className="rounded bg-fail px-4 py-2 font-medium text-black disabled:opacity-50">
              {busy ? 'Deleting…' : 'Delete my account'}
            </button>
          </div>
          {error && <p id="delete-error" role="alert" className="mt-2 text-sm text-fail">{error}</p>}
        </form>
      </section>
      <Link to="/audits" className="mt-8 inline-block text-link underline">Back to your audits</Link>
    </main>
  );
}

export function AccountDeleted() {
  // Shown once; after this, signed-out pages go to sign-in as usual.
  useEffect(() => {
    try {
      sessionStorage.removeItem(ACCOUNT_DELETED_KEY);
    } catch {
      /* ignore */
    }
  }, []);
  return (
    <main className="mx-auto max-w-2xl p-6">
      <h1 className="text-3xl font-medium tracking-tight">Your account is deleted</h1>
      <p className="mt-2 text-muted">Your audits, reports, screenshots and PDFs are gone.</p>
      <Link to="/login" className="mt-6 inline-block text-link underline">Sign in with another email</Link>
    </main>
  );
}
