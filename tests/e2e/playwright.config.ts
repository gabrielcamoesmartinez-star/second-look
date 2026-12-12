import { defineConfig, devices } from '@playwright/test';

/**
 * End-to-end against a deployed Second Look (the live site by default).
 * Needs SUPABASE_SERVICE_ROLE_KEY in the environment to create and remove a
 * throwaway test user; see tests/e2e/README.md.
 */
export default defineConfig({
  testDir: '.',
  timeout: 240_000,
  expect: { timeout: 15_000 },
  fullyParallel: false,
  workers: 1,
  retries: 0,
  reporter: [['list']],
  use: {
    baseURL: process.env['E2E_BASE_URL'] ?? 'https://second-look-pink.vercel.app',
    trace: 'retain-on-failure',
    ...devices['Desktop Chrome'],
  },
});
