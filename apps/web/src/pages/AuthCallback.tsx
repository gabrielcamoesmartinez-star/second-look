import { useEffect, useState } from 'react';
import { Navigate } from 'react-router';
import { useAuth } from '../lib/auth.tsx';

/** Supabase exchanges the PKCE code automatically (detectSessionInUrl). We only handle errors. */
export function AuthCallback() {
  const { session } = useAuth();
  const [failed, setFailed] = useState(false);
  const params = new URLSearchParams(window.location.search + window.location.hash.replace(/^#/, '&'));
  const errorCode = params.get('error_code') ?? params.get('error');

  useEffect(() => {
    const t = setTimeout(() => setFailed(true), 8000);
    return () => clearTimeout(t);
  }, []);

  if (errorCode) return <Navigate to="/login?error=expired" replace />;
  if (session) return <Navigate to="/audits" replace />;
  if (failed) return <Navigate to="/login?error=expired" replace />;
  return (
    <main aria-busy="true" className="grid min-h-[60vh] place-items-center px-5">
      <div className="fade-up flex flex-col items-center gap-5">
        <span aria-hidden="true" className="h-9 w-9 animate-spin rounded-full border-2 border-white/10 border-t-link motion-reduce:animate-none" />
        <p className="font-mono text-xs uppercase tracking-[.08em] text-muted">Signing you in…</p>
      </div>
    </main>
  );
}
