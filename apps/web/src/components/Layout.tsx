import { useEffect, useRef, useState, type ReactNode } from 'react';
import { Link, NavLink, useLocation } from 'react-router';
import { useAuth } from '../lib/auth.tsx';
import { useQuota } from '../lib/quota.tsx';
import { supabase } from '../lib/supabase.ts';
import { Wordmark } from './Logo.tsx';

export function Layout({ children }: { children: ReactNode }) {
  const { session } = useAuth();
  const { pathname } = useLocation();
  const { refresh } = useQuota();
  // Re-read the quota when moving between pages (e.g. back from a running audit).
  useEffect(refresh, [pathname, refresh]);
  useEffect(() => {
    document.title = pageTitle(pathname);
  }, [pathname]);
  // The print page is the PDF and the landing page has its own header: no app chrome.
  if (pathname.endsWith('/print') || pathname === '/') return <>{children}</>;
  return (
    <div className="relative isolate min-h-screen overflow-x-clip">
      <div className="atmosphere" aria-hidden="true">
        <div className="atmosphere-fade" />
      </div>
      <a href="#main" className="sr-only focus:not-sr-only focus:absolute focus:left-4 focus:top-4 focus:z-50 focus:rounded-lg focus:bg-white focus:px-4 focus:py-2 focus:text-black">
        Skip to content
      </a>
      <header>
        <div className="mx-auto flex max-w-[1280px] items-center gap-4 px-5 py-4 sm:gap-7 sm:px-10 sm:py-5">
          <Link to={session ? "/audits" : "/"} aria-label={session ? "Second Look, your audits" : "Second Look, home"} className="rounded-md">
            <Wordmark />
          </Link>
          {session && (
            <>
              <nav aria-label="Main" className="hidden gap-1.5 rounded-full border border-white/[.08] bg-white/[.04] p-[5px] sm:flex">
                <PillLink to="/audits">Audits</PillLink>
                <PillLink to="/account">Account</PillLink>
              </nav>
              <div className="ml-auto flex items-center gap-3 sm:gap-4">
                <QuotaMeter />
                <AccountMenu email={session.user.email ?? ''} />
              </div>
            </>
          )}
        </div>
      </header>
      <div id="main" tabIndex={-1} className="outline-none">
        {children}
      </div>
    </div>
  );
}

function PillLink({ to, children }: { to: string; children: ReactNode }) {
  return (
    <NavLink
      to={to}
      className={({ isActive }) =>
        `rounded-full px-4 py-[7px] text-[13.5px] transition-colors ${
          isActive
            ? 'bg-gradient-to-b from-white/[.16] to-white/[.04] text-white shadow-[inset_0_1px_0_rgba(255,255,255,.25)]'
            : 'text-muted hover:text-white'
        }`
      }
    >
      {children}
    </NavLink>
  );
}

function QuotaMeter() {
  const { remaining, limit } = useQuota();
  if (remaining === null) return null;
  const used = limit - remaining;
  return (
    <p
      className="flex items-center gap-2.5 whitespace-nowrap font-mono text-[11px] uppercase tracking-[.06em] text-muted sm:text-xs"
      aria-label={`${remaining} of ${limit} audits left today`}
    >
      <span className="hidden sm:inline" aria-hidden="true">Today</span>
      <span className="inline-flex gap-[3px] max-[400px]:hidden" aria-hidden="true">
        {Array.from({ length: limit }, (_, i) => (
          <span key={i} className={`h-1 w-3.5 rounded-sm ${i < used ? 'bg-white/[.14]' : 'bg-link'}`} />
        ))}
      </span>
      <span aria-hidden="true">
        {remaining} of {limit} left
      </span>
    </p>
  );
}

function AccountMenu({ email }: { email: string }) {
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDivElement>(null);
  const button = useRef<HTMLButtonElement>(null);
  const { pathname } = useLocation();

  useEffect(() => setOpen(false), [pathname]);
  useEffect(() => {
    if (!open) return;
    const onDown = (e: MouseEvent) => {
      if (!ref.current?.contains(e.target as Node)) setOpen(false);
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setOpen(false);
        button.current?.focus();
      }
    };
    document.addEventListener('mousedown', onDown);
    document.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('mousedown', onDown);
      document.removeEventListener('keydown', onKey);
    };
  }, [open]);

  return (
    <div ref={ref} className="relative">
      <button
        ref={button}
        type="button"
        aria-expanded={open}
        aria-controls="account-menu"
        aria-label="Account menu"
        onClick={() => setOpen((o) => !o)}
        className="flex h-9 w-9 items-center justify-center rounded-full border border-white/[.22] bg-[radial-gradient(circle_at_30%_25%,#3a3a3e,#121214)] text-[13px] font-semibold uppercase"
      >
        {email.charAt(0) || '?'}
      </button>
      {open && (
        <div
          id="account-menu"
          className="glass absolute right-0 top-12 z-20 w-64 p-2 text-sm backdrop-blur-xl"
        >
          <p className="truncate px-3 py-2 text-muted">{email}</p>
          <Link to="/account" className="block rounded-lg px-3 py-2 font-medium text-white hover:bg-white/[.06]">
            Account
          </Link>
          <button
            type="button"
            onClick={() => void supabase.auth.signOut()}
            className="block w-full rounded-lg px-3 py-2 text-left font-medium text-white hover:bg-white/[.06]"
          >
            Sign out
          </button>
        </div>
      )}
    </div>
  );
}

const BASE_TITLE = 'Second Look · See why your website loses enquiries';
const TITLES: Record<string, string> = {
  '/login': 'Sign in',
  '/audits': 'Your audits',
  '/account': 'Account',
  '/account-deleted': 'Account deleted',
  '/privacy': 'Privacy',
  '/terms': 'Terms',
  '/bot': 'Our crawler',
  '/admin/stats': 'Stats',
};

/** Tab title per route. Report pages set their own once the site is known. */
export function pageTitle(pathname: string): string {
  if (pathname === '/') return BASE_TITLE;
  const t = TITLES[pathname] ?? (pathname.endsWith('/running') ? 'Running audit' : pathname.startsWith('/audits/') || pathname.startsWith('/r/') ? 'Report' : 'Page not found');
  return `${t} · Second Look`;
}
