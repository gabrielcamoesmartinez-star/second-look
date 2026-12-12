import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { BrowserRouter, Link, Navigate, Route, Routes } from 'react-router';
import { Layout } from './components/Layout.tsx';
import { AuthProvider, RequireAuth } from './lib/auth.tsx';
import { QuotaProvider } from './lib/quota.tsx';
import { isConfigured } from './lib/supabase.ts';
import { AuthCallback } from './pages/AuthCallback.tsx';
import { Audits } from './pages/Audits.tsx';
import { Login } from './pages/Login.tsx';
import { Report } from './pages/Report.tsx';
import { Running } from './pages/Running.tsx';
import { Shared } from './pages/Shared.tsx';
import { Print } from './pages/Print.tsx';
import { Account, AccountDeleted } from './pages/Account.tsx';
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
          <Routes>
            {/* The landing page is Stage 5; until then / goes to the app. */}
            <Route path="/" element={<Navigate to="/audits" replace />} />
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
            <Route
              path="*"
              element={
                <main className="p-8">
                  <h1 className="text-2xl">Page not found</h1>
                  <Link to="/audits" className="mt-2 inline-block text-link underline">Go to your audits</Link>
                </main>
              }
            />
          </Routes>
        </Layout>
      </BrowserRouter>
      </QuotaProvider>
    </AuthProvider>
  );
}

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <App />
  </StrictMode>,
);
