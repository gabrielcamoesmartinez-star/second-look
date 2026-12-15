import { createClient } from '@supabase/supabase-js';
import { SUPABASE_ANON_KEY, SUPABASE_URL } from './env.ts';

export { AUDITS_PER_USER_PER_DAY, BOOKING_URL, CONTACT_EMAIL, isConfigured, SUPABASE_ANON_KEY, SUPABASE_URL } from './env.ts';

export const supabase = createClient(SUPABASE_URL || 'http://not-configured.invalid', SUPABASE_ANON_KEY || 'missing', {
  auth: { flowType: 'pkce', detectSessionInUrl: true, persistSession: true },
});

export const ARTIFACT_BUCKET = 'audit-artifacts';
