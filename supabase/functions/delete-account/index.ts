// Deno entry point for the delete-account Edge Function.
import { createClient } from 'npm:@supabase/supabase-js@2.46.1';
import { handleDeleteAccount } from './handler.ts';

const env = (k: string): string => {
  const v = Deno.env.get(k);
  if (!v) throw new Error(`Missing env ${k}`);
  return v;
};
const SUPABASE_URL = env('SUPABASE_URL');
const BUCKET = 'audit-artifacts';
const anon = createClient(SUPABASE_URL, env('SUPABASE_ANON_KEY'), { auth: { persistSession: false } });
const service = createClient(SUPABASE_URL, env('SUPABASE_SERVICE_ROLE_KEY'), { auth: { persistSession: false } });
const ALLOWED_ORIGIN = env('PUBLIC_SITE_URL').replace(/\/$/, '');

/** Every file path under `dir`, one folder level down (layout is <user>/<audit>/<file>). */
async function listFiles(dir: string, depth: number): Promise<string[]> {
  const out: string[] = [];
  for (let offset = 0; ; offset += 100) {
    const { data, error } = await service.storage.from(BUCKET).list(dir, { limit: 100, offset });
    if (error) throw new Error(`list ${dir}: ${error.message}`);
    for (const e of data ?? []) {
      const path = `${dir}/${e.name}`;
      if (e.id !== null) out.push(path);
      else if (depth > 0) out.push(...(await listFiles(path, depth - 1)));
    }
    if ((data ?? []).length < 100) return out;
  }
}

Deno.serve((req) =>
  handleDeleteAccount(req, {
    allowedOrigin: ALLOWED_ORIGIN,
    async getUserId(jwt) {
      const { data, error } = await anon.auth.getUser(jwt);
      return error || !data.user ? null : data.user.id;
    },
    async hasActiveAudit(userId) {
      const { count, error } = await service.from('audits').select('id', { count: 'exact', head: true }).eq('user_id', userId).in('status', ['queued', 'running']);
      if (error) throw new Error(error.message);
      return (count ?? 0) > 0;
    },
    async removeFiles(userId) {
      const files = await listFiles(userId, 1);
      for (let i = 0; i < files.length; i += 100) {
        const { error } = await service.storage.from(BUCKET).remove(files.slice(i, i + 100));
        if (error) throw new Error(`remove: ${error.message}`);
      }
      if ((await listFiles(userId, 1)).length > 0) throw new Error('files still there after delete');
      return files.length;
    },
    async deleteUser(userId) {
      const { error } = await service.auth.admin.deleteUser(userId);
      if (error) throw new Error(error.message);
    },
  }),
);
