/**
 * What may leave for error reporting (Sentry). No emails, no tokens: share links, print tokens,
 * sign-in codes and Supabase access tokens are replaced before anything is sent.
 */
const EMAIL = /[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}/gi;
const SHARE_PATH = /\/r\/[0-9a-f]{16,}/gi;
const SECRET_PARAM = /([?&#](?:t|token|code|access_token|refresh_token|provider_token|apikey|key)=)[^&#\s]*/gi;
const JWT = /\beyJ[\w-]+\.[\w-]+\.[\w-]+/g;

export function scrubText(s: string): string {
  return s.replace(SHARE_PATH, '/r/[token]').replace(SECRET_PARAM, '$1[redacted]').replace(JWT, '[jwt]').replace(EMAIL, '[email]');
}
