import { useEffect, useRef, useState, type CSSProperties, type FormEvent, type ReactNode } from 'react';
import { Link, useNavigate } from 'react-router';
import { RETENTION_DAYS } from '@second-look/shared';
import { deleteAccount, listRunsLite } from '../lib/api.ts';
import { ACCOUNT_DELETED_KEY, useAuth } from '../lib/auth.tsx';
import { siteLabel, untilReset } from '../lib/home.ts';
import { useQuota } from '../lib/quota.tsx';
import { supabase } from '../lib/supabase.ts';
import { EmailText } from './Login.tsx';

interface Runs {
  audits: number;
  sites: number;
  since: string | null;
}

export function Account() {
  const { session } = useAuth();
  const { remaining, limit } = useQuota();
  const [runs, setRuns] = useState<Runs | null>(null);
  const [runsError, setRunsError] = useState(false);

  useEffect(() => {
    listRunsLite().then(
      (rows) => {
        const oldest = rows.reduce<string | null>((min, r) => (!min || r.created_at < min ? r.created_at : min), null);
        setRuns({ audits: rows.length, sites: new Set(rows.map((r) => siteLabel(r.input_url))).size, since: oldest });
      },
      () => setRunsError(true),
    );
  }, []);

  const email = session?.user.email ?? '';
  const joined = session?.user.created_at ? fmtDate(session.user.created_at) : null;

  return (
    <main className="mx-auto max-w-[880px] px-5 pb-24 pt-6 sm:px-10 sm:pt-10">
      <header className="fade-up">
        <p className="eyebrow">Account</p>
        <h1 className="mt-4 break-words text-[26px] font-medium leading-tight tracking-[-.03em] sm:text-[40px]"><EmailText email={email} /></h1>
        <p className="mt-2 text-[15px] text-muted">
          Signs in with an emailed link{joined ? ` · member since ${joined}` : ''}
        </p>
      </header>

      <div className="mt-9 grid gap-4 sm:grid-cols-2">
        <Panel i={0} label="Today">
          {remaining === null ? (
            <p className="text-muted">Couldn't read today's audits.</p>
          ) : (
            <>
              <p className="text-[34px] font-medium leading-none tracking-[-.03em]">
                {remaining} <span className="text-[17px] text-muted">of {limit} audits left</span>
              </p>
              <div className="mt-4 flex gap-1.5" aria-hidden="true">
                {Array.from({ length: limit }, (_, i) => (
                  <span key={i} className={`h-1.5 flex-1 rounded-full ${i < limit - remaining ? 'bg-white/[.12]' : 'bg-link'}`} />
                ))}
              </div>
              <p className="mt-3.5 text-sm text-muted">Resets in {untilReset()} (midnight UTC).</p>
            </>
          )}
        </Panel>

        <Panel i={1} label="Your audits">
          {runsError ? (
            <p className="text-muted">Couldn't load your audits.</p>
          ) : !runs ? (
            <p className="text-muted" aria-busy="true">Loading…</p>
          ) : runs.audits === 0 ? (
            <p className="text-muted">No audits yet.</p>
          ) : (
            <>
              <p className="text-[34px] font-medium leading-none tracking-[-.03em]">
                {runs.audits}{' '}
                <span className="text-[17px] text-muted">
                  {runs.audits === 1 ? 'audit' : 'audits'} of {runs.sites} {runs.sites === 1 ? 'site' : 'sites'}
                </span>
              </p>
              {runs.since && <p className="mt-4 text-sm text-muted">Oldest kept: {fmtDate(runs.since)}</p>}
              <Link to="/audits" className="mt-2 inline-block text-sm text-link hover:text-white">
                Go to your audits →
              </Link>
            </>
          )}
        </Panel>
      </div>

      <Panel i={2} label="Your data" className="mt-4">
        <ul className="grid gap-2.5 text-[15px] text-white/90">
          <Bullet>Audits, screenshots and PDFs are deleted {RETENTION_DAYS} days after they're run.</Bullet>
          <Bullet>Share links stop working when the audit is deleted.</Bullet>
          <Bullet>Deleting your account removes everything straight away.</Bullet>
        </ul>
      </Panel>

      <SignOut />
      <DeleteAccount />
    </main>
  );
}

function Panel({ i, label, className = '', children }: { i: number; label: string; className?: string; children: ReactNode }) {
  return (
    <section
      aria-label={label}
      className={`card fade-up p-6 ${className}`}
      style={{ '--d': `${80 + i * 80}ms` } as CSSProperties}
    >
      <p className="mb-4 font-mono text-xs uppercase tracking-[.08em] text-muted">{label}</p>
      {children}
    </section>
  );
}

function Bullet({ children }: { children: ReactNode }) {
  return (
    <li className="flex gap-3">
      <span aria-hidden="true" className="mt-[8px] h-1.5 w-1.5 shrink-0 rounded-full bg-white/40" />
      {children}
    </li>
  );
}

function SignOut() {
  const [busy, setBusy] = useState(false);
  return (
    <div className="fade-up mt-4 flex flex-wrap items-center justify-between gap-4 rounded-[20px] border border-white/[.09] px-6 py-5 [--d:320ms]">
      <p className="text-[15px] text-muted">Sign out of Second Look on this browser.</p>
      <button
        type="button"
        disabled={busy}
        onClick={() => {
          setBusy(true);
          void supabase.auth.signOut();
        }}
        className="btn-ghost h-11 text-sm"
      >
        {busy ? 'Signing out…' : 'Sign out'}
      </button>
    </div>
  );
}

function DeleteAccount() {
  const navigate = useNavigate();
  const [open, setOpen] = useState(false);
  const [confirm, setConfirm] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const ready = confirm === 'DELETE';
  // Keyboard focus goes back to "Delete account…" when the confirm form closes.
  const openButton = useRef<HTMLButtonElement>(null);
  const wasOpen = useRef(false);
  useEffect(() => {
    if (wasOpen.current && !open) openButton.current?.focus();
    wasOpen.current = open;
  }, [open]);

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
    <section
      aria-labelledby="delete-heading"
      className={`fade-up mt-12 rounded-[20px] border p-6 transition-colors [--d:400ms] ${open ? 'border-fail/45 bg-fail/[.04]' : 'border-white/[.09]'}`}
    >
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div className="max-w-[520px]">
          <h2 id="delete-heading" className="text-lg font-medium tracking-tight">
            Delete account
          </h2>
          <p className="mt-1.5 text-[15px] leading-relaxed text-muted">
            Deletes your account and every audit, report, screenshot, PDF, share link and flag. It can't be undone.
          </p>
        </div>
        {!open && (
          <button ref={openButton} type="button" onClick={() => setOpen(true)} aria-expanded={false} aria-controls="delete-form" className="btn-ghost h-11 text-sm text-fail">
            Delete account…
          </button>
        )}
      </div>

      {open && (
        <form id="delete-form" onSubmit={(e) => void onSubmit(e)} className="pop-in mt-6 border-t border-fail/20 pt-6" noValidate>
          <label htmlFor="confirm" className="block text-sm text-muted">
            Type <span className="font-mono text-white">DELETE</span> to confirm
          </label>
          <div className="mt-2.5 flex flex-col gap-2.5 sm:flex-row">
            <input
              id="confirm"
              value={confirm}
              onChange={(e) => setConfirm(e.target.value)}
              autoComplete="off"
              autoCapitalize="characters"
              spellCheck={false}
              autoFocus
              className="h-12 min-w-0 rounded-[12px] sm:flex-1 border border-white/[.14] bg-black/40 px-4 font-mono outline-none focus:border-fail/70 focus:ring-2 focus:ring-fail/30"
              aria-describedby={error ? 'delete-error' : undefined}
            />
            <button
              type="submit"
              disabled={!ready || busy}
              aria-busy={busy}
              className="h-12 rounded-[12px] bg-fail px-5 font-medium text-black transition-opacity disabled:cursor-not-allowed disabled:opacity-40"
            >
              {busy ? 'Deleting…' : 'Delete my account'}
            </button>
            <button
              type="button"
              onClick={() => {
                setOpen(false);
                setConfirm('');
                setError(null);
              }}
              disabled={busy}
              className="btn-ghost h-12 text-sm"
            >
              Keep my account
            </button>
          </div>
          {error && (
            <p id="delete-error" role="alert" className="mt-3 text-sm text-fail">
              {error}
            </p>
          )}
        </form>
      )}
    </section>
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
    <main className="mx-auto max-w-[560px] px-5 pb-24 pt-16 text-center sm:pt-24">
      <div className="fade-up">
        <div aria-hidden="true" className="mx-auto grid h-14 w-14 place-items-center rounded-2xl border border-white/15 bg-white/[.04]">
          <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="#9A9A9A" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round">
            <path d="m5 12 5 5 9-10" />
          </svg>
        </div>
        <h1 className="mt-7 text-[32px] font-medium leading-tight tracking-[-.03em] sm:text-[40px]">
          Your account is <span className="serif-i text-[1.07em] text-muted">deleted</span>
        </h1>
        <p className="mt-4 text-[16px] leading-relaxed text-muted">
          Your audits, reports, screenshots, PDFs and share links are gone. Thanks for trying Second Look.
        </p>
        <Link to="/login" className="btn-ghost mt-8 h-12 px-5 text-sm">
          Sign in with another email
        </Link>
      </div>
    </main>
  );
}

function fmtDate(iso: string): string {
  return new Date(iso).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' });
}
