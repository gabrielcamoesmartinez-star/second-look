// Deno entry point for the flag-check Edge Function.
import { createClient } from 'npm:@supabase/supabase-js@2.46.1';
import { handleFlagCheck } from './handler.ts';

const env = (k: string): string => {
  const v = Deno.env.get(k);
  if (!v) throw new Error(`Missing env ${k}`);
  return v;
};
const SUPABASE_URL = env('SUPABASE_URL');
const anon = createClient(SUPABASE_URL, env('SUPABASE_ANON_KEY'), { auth: { persistSession: false } });
const service = createClient(SUPABASE_URL, env('SUPABASE_SERVICE_ROLE_KEY'), { auth: { persistSession: false } });
const ALLOWED_ORIGIN = env('PUBLIC_SITE_URL').replace(/\/$/, '');

Deno.serve((req) =>
  handleFlagCheck(req, {
    allowedOrigin: ALLOWED_ORIGIN,
    async getUserId(jwt) {
      const { data, error } = await anon.auth.getUser(jwt);
      return error || !data.user ? null : data.user.id;
    },
    async flag({ checkResultId, userId, note, remove }) {
      const { data, error } = await service.rpc('flag_check', { p_check: checkResultId, p_user: userId, p_note: note, p_remove: remove });
      if (error) throw new Error(error.message);
      return String(data);
    },
  }),
);
