import { useEffect, useRef, useState, type CSSProperties, type FormEvent, type ReactNode } from 'react';
import { Link, Navigate, useSearchParams } from 'react-router';
import { RETENTION_DAYS } from '@second-look/shared';
import { useAuth } from '../lib/auth.tsx';
import { supabase, AUDITS_PER_USER_PER_DAY } from '../lib/supabase.ts';
import { EXAMPLE_SHARE_TOKEN } from '../lib/example.ts';

type State = { kind: 'idle' } | { kind: 'sending' } | { kind: 'sent'; email: string } | { kind: 'error'; message: string };

const RESEND_AFTER_S = 60;

export function Login() {
  const { session } = useAuth();
  const [params] = useSearchParams();
  const [email, setEmail] = useState('');
  const [state, setState] = useState<State>({ kind: 'idle' });
  const expired = params.get('error') === 'expired';

  if (session) return <Navigate to="/audits" replace />;

  async function send(address: string) {
    setState({ kind: 'sending' });
    const { error } = await supabase.auth.signInWithOtp({
      email: address,
      options: { emailRedirectTo: `${window.location.origin}/auth/callback` },
    });
    setState(error ? { kind: 'error', message: friendly(error.message) } : { kind: 'sent', email: address });
  }

  function onSubmit(e: FormEvent) {
    e.preventDefault();
    void send(email.trim());
  }

  const valid = /^\S+@\S+\.\S+$/.test(email.trim());

  return (
    <main className="mx-auto grid max-w-[1180px] gap-x-16 gap-y-8 px-5 pb-20 pt-8 sm:px-10 sm:pt-14 lg:min-h-[calc(100vh-180px)] lg:grid-cols-[1.05fr_.95fr] lg:content-center lg:pt-10">
      <section className="fade-up lg:col-start-1" aria-labelledby="login-heading">
        <p className="eyebrow">Sign in</p>
        <h1 id="login-heading" className="mt-5 text-[40px] font-medium leading-[1.02] tracking-[-.035em] sm:text-[56px] lg:text-[64px]">
          Take a second <span className="serif-i chrome-text text-[1.07em] tracking-[-.03em]">look</span>
        </h1>
        <p className="mt-5 max-w-[460px] text-[17px] leading-relaxed text-muted">
          Check what a customer sees on their phone, and get the fixes that win more calls and bookings, in plain English.
        </p>
      </section>

      <section className="fade-up [--d:150ms] lg:col-start-2 lg:row-span-2 lg:row-start-1 lg:self-center" aria-label="Sign-in form">
        <div className="glass relative overflow-hidden p-6 sm:p-8">
          {state.kind === 'sent' ? (
            <Sent email={state.email} onResend={() => void send(state.email)} onChange={() => setState({ kind: 'idle' })} />
          ) : (
            <>
              <h2 className="text-xl font-medium tracking-tight">Email me a sign-in link</h2>
              <p className="mt-1.5 text-sm text-muted">New here? The same link creates your account.</p>

              {expired && (
                <p role="alert" className="mt-5 flex gap-3 rounded-xl border border-warn/35 bg-warn/[.07] p-3.5 text-sm text-warn">
                  <span aria-hidden="true" className="mt-[3px] h-2 w-2 shrink-0 rounded-full bg-warn" />
                  That link has expired or was already used. Send yourself a new one.
                </p>
              )}

              <form onSubmit={onSubmit} className="mt-6" noValidate>
                <label htmlFor="email" className="block font-mono text-xs uppercase tracking-[.08em] text-muted">
                  Email
                </label>
                <input
                  id="email"
                  type="email"
                  autoComplete="email"
                  inputMode="email"
                  placeholder="you@yourbusiness.pt"
                  required
                  value={email}
                  onChange={(e) => {
                    setEmail(e.target.value);
                    if (state.kind === 'error') setState({ kind: 'idle' });
                  }}
                  className="mt-2.5 h-14 w-full rounded-[14px] border border-white/[.14] bg-black/40 px-4 text-[16px] outline-none transition-colors placeholder:text-dim focus:border-link/70 focus:ring-2 focus:ring-link/40"
                  aria-invalid={state.kind === 'error'}
                  aria-describedby={state.kind === 'error' ? 'email-error' : undefined}
                />
                {state.kind === 'error' && (
                  <p id="email-error" role="alert" className="mt-2.5 text-sm text-fail">
                    {state.message}
                  </p>
                )}
                <button
                  type="submit"
                  disabled={state.kind === 'sending' || !valid}
                  aria-busy={state.kind === 'sending'}
                  className="btn-solid mt-4 h-14 w-full text-[15px]"
                >
                  {state.kind === 'sending' ? 'Sending…' : 'Email me a link'}
                </button>
              </form>
              <p className="mt-5 text-xs leading-relaxed text-dim">
                Open the link on this device and in this browser. It works once and expires after an hour.
              </p>
            </>
          )}
        </div>
      </section>

      <section className="lg:col-start-1" aria-label="About Second Look">
        <ul className="grid max-w-[460px] gap-3 text-[15px]">
          <Fact i={0}>No password. We email you a link that signs you in.</Fact>
          <Fact i={1}>{AUDITS_PER_USER_PER_DAY} audits a day, free.</Fact>
          <Fact i={2}>Reports are deleted after {RETENTION_DAYS} days, or sooner if you delete your account.</Fact>
        </ul>
        <Link
          to={`/r/${EXAMPLE_SHARE_TOKEN}`}
          className="mt-8 inline-flex items-center gap-2 font-mono text-xs uppercase tracking-[.08em] text-link hover:text-white"
        >
          See a real report first <span aria-hidden="true">→</span>
        </Link>
      </section>

    </main>
  );
}

function Fact({ i, children }: { i: number; children: ReactNode }) {
  return (
    <li className="fade-up flex gap-3 text-white/90" style={{ '--d': `${250 + i * 90}ms` } as CSSProperties}>
      <span aria-hidden="true" className="mt-[7px] h-1.5 w-1.5 shrink-0 rounded-full bg-link" />
      {children}
    </li>
  );
}

function Sent({ email, onResend, onChange }: { email: string; onResend: () => void; onChange: () => void }) {
  const [wait, setWait] = useState(RESEND_AFTER_S);
  const heading = useRef<HTMLHeadingElement>(null);
  useEffect(() => heading.current?.focus(), []);
  useEffect(() => {
    if (wait <= 0) return;
    const t = setTimeout(() => setWait((w) => w - 1), 1000);
    return () => clearTimeout(t);
  }, [wait]);

  return (
    <div role="status" className="pop-in">
      <div aria-hidden="true" className="relative mb-6 grid h-14 w-14 place-items-center rounded-2xl border border-link/30 bg-link/10 shadow-[0_0_40px_-8px_rgba(201,214,255,.45)]">
                <svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="#C9D6FF" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round">
          <rect x="3" y="5" width="18" height="14" rx="2.5" />
          <path d="m4 7 8 6 8-6" />
        </svg>
      </div>
      <h2 ref={heading} tabIndex={-1} className="text-xl font-medium tracking-tight outline-none">
        Check your inbox
      </h2>
      <p className="mt-2 text-[15px] leading-relaxed text-muted">
        We sent a sign-in link to
        <span className="my-1 block break-words font-medium text-white">
          <EmailText email={email} />
        </span>
        Open it on this device to sign in.
      </p>
      <p className="mt-4 text-sm text-dim">Nothing there after a minute? Look in spam or promotions.</p>
      <div className="mt-6 flex flex-wrap gap-2.5">
        <button
          type="button"
          onClick={() => {
            setWait(RESEND_AFTER_S);
            onResend();
          }}
          disabled={wait > 0}
          className="btn-ghost h-11 text-sm disabled:cursor-not-allowed disabled:opacity-50"
        >
          {wait > 0 ? `Send again in ${wait}s` : 'Send it again'}
        </button>
        <button type="button" onClick={onChange} className="btn-ghost h-11 text-sm">
          Use a different email
        </button>
      </div>
    </div>
  );
}

/** Lets a long address wrap after the @ instead of mid-word. */
export function EmailText({ email }: { email: string }) {
  const at = email.indexOf('@');
  if (at < 0) return <>{email}</>;
  return (
    <>
      {email.slice(0, at)}
      <wbr />
      {email.slice(at)}
    </>
  );
}

function friendly(message: string): string {
  if (/rate limit/i.test(message)) return 'Too many sign-in emails. Wait a minute and try again.';
  if (/invalid/i.test(message)) return "That email address doesn't look right.";
  return 'We could not send the email. Try again.';
}
