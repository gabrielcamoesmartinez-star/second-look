// Deno entry point for the shared-report Edge Function (public: verify_jwt is off).
import { createClient } from 'npm:@supabase/supabase-js@2.46.1';
import { handleSharedReport } from './handler.ts';

const env = (k: string): string => {
  const v = Deno.env.get(k);
  if (!v) throw new Error(`Missing env ${k}`);
  return v;
};
const service = createClient(env('SUPABASE_URL'), env('SUPABASE_SERVICE_ROLE_KEY'), { auth: { persistSession: false } });
const ALLOWED_ORIGIN = env('PUBLIC_SITE_URL').replace(/\/$/, '');

Deno.serve((req) =>
  handleSharedReport(req, {
    allowedOrigin: ALLOWED_ORIGIN,
    async load(token) {
      const { data, error } = await service.rpc('get_shared_report', { p_token: token });
      if (error) throw new Error(error.message);
      return (data as Record<string, unknown> | null) ?? null;
    },
    async sign(path) {
      const { data, error } = await service.storage.from('audit-artifacts').createSignedUrl(path, 3600);
      return error ? null : data.signedUrl;
    },
  }),
);
