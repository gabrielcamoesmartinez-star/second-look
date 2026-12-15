import react from '@vitejs/plugin-react';
import { defineConfig, loadEnv } from 'vite';

// Only these PUBLIC values reach the browser. We deliberately do not use an
// envPrefix like "SUPABASE_", which would also expose SUPABASE_SERVICE_ROLE_KEY.
export default defineConfig(({ mode }) => {
  const env = { ...loadEnv(mode, '../../', ''), ...process.env };
  return {
    plugins: [react()],
    envPrefix: '__NEVER__',
    define: {
      __SUPABASE_URL__: JSON.stringify(env['SUPABASE_URL'] ?? ''),
      __SUPABASE_ANON_KEY__: JSON.stringify(env['SUPABASE_ANON_KEY'] ?? ''),
      __AUDITS_PER_USER_PER_DAY__: JSON.stringify(Number(env['AUDITS_PER_USER_PER_DAY'] ?? '3')),
      // Booking link on the PDF. Empty = the booking box is hidden (never a placeholder).
      __BOOKING_URL__: JSON.stringify(env['BOOKING_URL'] ?? ''),
      // Contact address on the privacy, terms and crawler pages. Empty = "to be added" note.
      __CONTACT_EMAIL__: JSON.stringify(env['CONTACT_EMAIL'] ?? ''),
      // Error reporting (Sentry). Empty = off. The release is the deployed commit on Vercel.
      __SENTRY_DSN__: JSON.stringify(env['SENTRY_DSN'] ?? ''),
      __RELEASE__: JSON.stringify((env['VERCEL_GIT_COMMIT_SHA'] ?? '').slice(0, 7)),
    },
    build: { sourcemap: true },
  };
});
