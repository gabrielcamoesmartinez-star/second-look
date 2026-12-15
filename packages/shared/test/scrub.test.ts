import { describe, expect, it } from 'vitest';
import { scrubText } from '../src/index.ts';

describe('scrubText (error reports)', () => {
  it('removes share tokens, print tokens, sign-in codes, JWTs and emails', () => {
    const s = scrubText(
      'https://x.app/r/0a4f06bcb61f46c88be3445ac764302abebf9fbc9ea84ff891752aaa0f33b4ea and /audits/1/print?t=abcdef&x=1 and /auth/callback?code=999 #access_token=eyJhbGciOi.eyJzdWIiOi.sig gabriel@example.com',
    );
    expect(s).not.toMatch(/0a4f06bc|abcdef|999|eyJ|gabriel@/);
    expect(s).toContain('/r/[token]');
    expect(s).toContain('?t=[redacted]&x=1');
    expect(s).toContain('[email]');
  });
  it('leaves ordinary text alone', () => {
    expect(scrubText('fetch_failed for https://canalizadordelisboa.pt/ in 12s')).toBe('fetch_failed for https://canalizadordelisboa.pt/ in 12s');
  });
});
