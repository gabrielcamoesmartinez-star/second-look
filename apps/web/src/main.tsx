import './lib/zod-config.ts';
import { lazy, StrictMode, Suspense } from 'react';
import { createRoot } from 'react-dom/client';
import { BrowserRouter, Link, Navigate, Route, Routes } from 'react-router';
import { Layout } from './components/Layout.tsx';
import { AuthProvider, RequireAuth } from './lib/auth.tsx';
import { QuotaProvider } from './lib/quota.tsx';
import { startErrorReporting } from './lib/sentry.ts';
import { isConfigured } from './lib/supabase.ts';
import { Landing } from './pages/Landing.tsx';
const Audits = lazy(() => import('./pages/Audits.tsx').then((m) => ({ default: m.Audits })));
const Login = lazy(() => import('./pages/Login.tsx').then((m) => ({ default: m.Login })));
const AuthCallback = lazy(() => import('./pages/AuthCallback.tsx').then((m) => ({ default: m.AuthCallback })));
const Report = lazy(() => import('./pages/Report.tsx').then((m) => ({ default: m.Report })));
const Running = lazy(() => import('./pages/Running.tsx').then((m) => ({ default: m.Running })));
const Shared = lazy(() => import('./pages/Shared.tsx').then((m) => ({ default: m.Shared })));
const Print = lazy(() => import('./pages/Print.tsx').then((m) => ({ default: m.Print })));
const Account = lazy(() => import('./pages/Account.tsx').then((m) => ({ default: m.Account })));
const Privacy = lazy(() => import('./pages/Legal.tsx').then((m) => ({ default: m.Privacy })));
const Terms = lazy(() => import('./pages/Legal.tsx').then((m) => ({ default: m.Terms })));
const Bot = lazy(() => import('./pages/Legal.tsx').then((m) => ({ default: m.Bot })));
const NotFound = lazy(() => import('./pages/Legal.tsx').then((m) => ({ default: m.NotFound })));
const AdminStats = lazy(() => import('./pages/AdminStats.tsx').then((m) => ({ default: m.AdminStats })));
const AccountDeleted = lazy(() => import('./pages/Account.tsx').then((m) => ({ default: m.AccountDeleted })));
import '@fontsource-variable/inter';
import '@fontsource/instrument-serif/400-italic.css';
import '@fontsource/ibm-plex-mono/400.css';
import '@fontsource/ibm-plex-mono/500.css';
import './index.css';

function App() {
  if (!isConfigured) {
    return (
      <main className="p-8">
        <h1 className="text-2xl">Not configured</h1>
        <p className="mt-2 text-muted">Set SUPABASE_URL and SUPABASE_ANON_KEY (see .env.example) and rebuild.</p>
      </main>
    );
  }
  return (
    <AuthProvider>
      <QuotaProvider>
      <BrowserRouter>
        <Layout>
          <Suspense fallback={<p aria-busy="true" className="p-8 text-muted">Loading…</p>}>
          <Routes>
            <Route path="/" element={<Landing />} />
            <Route path="/login" element={<Login />} />
            <Route path="/auth/callback" element={<AuthCallback />} />
            <Route path="/audits" element={<RequireAuth><Audits /></RequireAuth>} />
            <Route path="/audits/:id/running" element={<RequireAuth><Running /></RequireAuth>} />
            <Route path="/audits/:id" element={<RequireAuth><Report /></RequireAuth>} />
            {/* Not behind RequireAuth: the worker opens it with a print token. */}
            <Route path="/audits/:id/print" element={<Print />} />
            <Route path="/r/:shareToken" element={<Shared />} />
            <Route path="/account" element={<RequireAuth><Account /></RequireAuth>} />
            <Route path="/account-deleted" element={<AccountDeleted />} />
            <Route path="/admin/stats" element={<RequireAuth><AdminStats /></RequireAuth>} />
            <Route path="/privacy" element={<Privacy />} />
            <Route path="/terms" element={<Terms />} />
            <Route path="/bot" element={<Bot />} />
            <Route path="*" element={<NotFound />} />
          </Routes>
          </Suspense>
        </Layout>
      </BrowserRouter>
      </QuotaProvider>
    </AuthProvider>
  );
}

startErrorReporting();

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <App />
  </StrictMode>,
);
