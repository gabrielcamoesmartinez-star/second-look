import { describe, expect, it } from 'vitest';
import { loadEnv } from '../src/env.ts';

const base = {
  SUPABASE_URL: 'http://127.0.0.1:54321',
  SUPABASE_SERVICE_ROLE_KEY: 'x'.repeat(40),
  PAGESPEED_API_KEY: 'k'.repeat(20),
  PUBLIC_SITE_URL: 'http://localhost:5173',
};

describe('loadEnv', () => {
  it('treats empty lines from .env.example as not set', () => {
    const env = loadEnv({ ...base, ANTHROPIC_API_KEY: '', SENTRY_DSN: '', CHROMIUM_PATH: '', CLAUDE_MODEL: 'claude-haiku-5-5' });
    expect(env.ANTHROPIC_API_KEY).toBeUndefined();
    expect(env.SENTRY_DSN).toBeUndefined();
    expect(env.CHROMIUM_PATH).toBeUndefined();
  });

  it('still names what is missing', () => {
    expect(() => loadEnv({ ...base, PAGESPEED_API_KEY: '' })).toThrow(/PAGESPEED_API_KEY/);
  });
});
