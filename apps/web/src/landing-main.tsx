// Entry for `/` only: the landing page without the app shell, Supabase client or router, so the
// first paint needs little JavaScript. Every other path is served app.html (src/main.tsx).
import './lib/zod-config.ts';
import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { startErrorReporting } from './lib/sentry.ts';
import { Landing } from './pages/Landing.tsx';
import '@fontsource-variable/inter';
import '@fontsource/instrument-serif/400-italic.css';
import '@fontsource/ibm-plex-mono/400.css';
import '@fontsource/ibm-plex-mono/500.css';
import './index.css';

startErrorReporting();

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <Landing />
  </StrictMode>,
);
