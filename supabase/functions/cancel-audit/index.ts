// Deno entry point for the cancel-audit Edge Function.
import { createClient } from 'npm:@supabase/supabase-js@2.46.1';
import { handleCancelAudit } from './handler.ts';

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
  handleCancelAudit(req, {
    allowedOrigin: ALLOWED_ORIGIN,
    async getUserId(jwt) {
      const { data, error } = await anon.auth.getUser(jwt);
      return error || !data.user ? null : data.user.id;
    },
    async cancel({ auditId, userId }) {
      const { data, error } = await service.rpc('cancel_audit', { p_audit: auditId, p_user: userId });
      if (error) throw new Error(error.message);
      return String(data);
    },
  }),
);
