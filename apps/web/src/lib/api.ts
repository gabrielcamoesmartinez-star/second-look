import { ApiResult, AuditRow, AuditStepRow, CheckResultRow, CreateAuditResponse, errorCopy, FixRow } from '@second-look/shared';
import { z } from 'zod';
import { supabase, SUPABASE_URL } from './supabase.ts';

export async function createAudit(url: string, force = false): Promise<CreateAuditResponse> {
  const { data } = await supabase.auth.getSession();
  const token = data.session?.access_token;
  if (!token) return { ok: false, code: 'unauthorized', message: errorCopy('unauthorized').message };
  let res: Response;
  try {
    res = await fetch(`${SUPABASE_URL}/functions/v1/create-audit`, {
      method: 'POST',
      headers: { authorization: `Bearer ${token}`, 'content-type': 'application/json' },
      body: JSON.stringify({ url, force }),
    });
  } catch {
    return { ok: false, code: 'internal', message: 'Could not reach the server. Check your connection.' };
  }
  const parsed = CreateAuditResponse.safeParse(await res.json().catch(() => null));
  return parsed.success ? parsed.data : { ok: false, code: 'internal', message: errorCopy('internal').message };
}

/** POST to one of our Edge Functions with the user's token; always resolves to { ok } or { ok:false, message }. */
async function callFunction(name: string, body: unknown): Promise<ApiResult> {
  const { data } = await supabase.auth.getSession();
  const token = data.session?.access_token;
  if (!token) return { ok: false, code: 'unauthorized', message: errorCopy('unauthorized').message };
  try {
    const res = await fetch(`${SUPABASE_URL}/functions/v1/${name}`, {
      method: 'POST',
      headers: { authorization: `Bearer ${token}`, 'content-type': 'application/json' },
      body: JSON.stringify(body),
    });
    const parsed = ApiResult.safeParse(await res.json().catch(() => null));
    return parsed.success ? parsed.data : { ok: false, code: 'internal', message: errorCopy('internal').message };
  } catch {
    return { ok: false, code: 'internal', message: 'Could not reach the server. Check your connection.' };
  }
}

export const cancelAudit = (auditId: string) => callFunction('cancel-audit', { auditId });

// Derived from the schema so a new column can't be validated but never fetched.
const AUDIT_COLUMNS = Object.keys(AuditRow.shape).join(',');

export async function listAudits(): Promise<AuditRow[]> {
  const { data, error } = await supabase.from('audits').select(AUDIT_COLUMNS).order('created_at', { ascending: false }).limit(50);
  if (error) throw new Error(error.message);
  return z.array(AuditRow).parse(data);
}

export async function getAudit(id: string): Promise<{ audit: AuditRow | null; steps: AuditStepRow[] }> {
  const [a, s] = await Promise.all([
    supabase.from('audits').select(AUDIT_COLUMNS).eq('id', id).maybeSingle(),
    supabase.from('audit_steps').select('*').eq('audit_id', id),
  ]);
  if (a.error) throw new Error(a.error.message);
  if (s.error) throw new Error(s.error.message);
  return { audit: a.data ? AuditRow.parse(a.data) : null, steps: z.array(AuditStepRow).parse(s.data ?? []) };
}

export async function getChecksAndFixes(id: string): Promise<{ checks: CheckResultRow[]; fixes: FixRow[] }> {
  const [c, f] = await Promise.all([
    supabase.from('check_results').select('*').eq('audit_id', id),
    supabase.from('fixes').select('*').eq('audit_id', id).order('rank'),
  ]);
  if (c.error) throw new Error(c.error.message);
  if (f.error) throw new Error(f.error.message);
  return { checks: z.array(CheckResultRow).parse(c.data ?? []), fixes: z.array(FixRow).parse(f.data ?? []) };
}

export async function quotaRemaining(limit: number): Promise<number> {
  const { data, error } = await supabase.rpc('quota_remaining', { p_user_limit: limit });
  if (error) throw new Error(error.message);
  return z.number().int().nullable().parse(data) ?? limit;
}

export async function signedArtifactUrl(path: string): Promise<string | null> {
  const { data, error } = await supabase.storage.from('audit-artifacts').createSignedUrl(path, 600);
  return error ? null : data.signedUrl;
}

export const TERMINAL = new Set(['complete', 'partial', 'failed', 'cancelled']);
