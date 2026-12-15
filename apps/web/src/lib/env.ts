// Build-time settings (vite define). No client libraries here, so any page can import it cheaply.
declare const __SUPABASE_URL__: string;
declare const __SUPABASE_ANON_KEY__: string;
declare const __AUDITS_PER_USER_PER_DAY__: number;
declare const __BOOKING_URL__: string;
declare const __CONTACT_EMAIL__: string;

export const SUPABASE_URL = __SUPABASE_URL__;
export const SUPABASE_ANON_KEY = __SUPABASE_ANON_KEY__;
export const AUDITS_PER_USER_PER_DAY = __AUDITS_PER_USER_PER_DAY__;
export const BOOKING_URL = __BOOKING_URL__;
export const CONTACT_EMAIL = __CONTACT_EMAIL__;
export const isConfigured = SUPABASE_URL.length > 0 && SUPABASE_ANON_KEY.length > 0;

/**
 * Whether this browser has a stored sign-in, without loading the Supabase client. Only a hint
 * for the landing page's buttons: the app itself checks the session properly.
 */
export function hasStoredSession(): boolean {
  try {
    const ref = new URL(SUPABASE_URL).hostname.split('.')[0];
    const raw = localStorage.getItem(`sb-${ref}-auth-token`);
    if (!raw) return false;
    const s = JSON.parse(raw) as { refresh_token?: unknown };
    return typeof s.refresh_token === 'string' && s.refresh_token.length > 0;
  } catch {
    return false;
  }
}
