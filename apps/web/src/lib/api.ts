import { ApiResult, AuditRow, AuditStepRow, SiteRow, CheckResultRow, CreateAuditResponse, errorCopy, FixRow, FlagRow, ReportData, SharedReportResponse } from '@second-look/shared';
import { z } from 'zod';
import { supabase, SUPABASE_ANON_KEY, SUPABASE_URL } from './supabase.ts';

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
export const deleteAccount = () => callFunction('delete-account', { confirm: 'DELETE' });
export const flagCheck = (checkResultId: string, note: string | null, remove = false) =>
  callFunction('flag-check', { checkResultId, note: note ?? undefined, remove });

/** The signed-in user's flags on these check results (RLS: own rows only). */
export async function listFlags(checkResultIds: string[]): Promise<FlagRow[]> {
  if (checkResultIds.length === 0) return [];
  const { data, error } = await supabase.from('flags').select('check_result_id,note').in('check_result_id', checkResultIds);
  if (error) throw new Error(error.message);
  return z.array(FlagRow).parse(data ?? []);
}

/** The owner's share link for a finished audit (created on first use, then reused). */
export async function createShareLink(auditId: string): Promise<{ ok: true; url: string } | { ok: false; message: string }> {
  const { data, error } = await supabase.rpc('create_share_token', { p_audit: auditId });
  if (error) {
    return { ok: false, message: /not_finished/.test(error.message) ? 'Only a finished report can be shared.' : "Couldn't create the share link. Try again." };
  }
  return { ok: true, url: `${window.location.origin}/r/${z.string().parse(data)}` };
}

/** Print page, opened by the worker with a 5-minute print token (no signed-in user). */
export async function getPrintReport(auditId: string, token: string): Promise<ReportData | null> {
  const { data, error } = await supabase.rpc('get_print_report', { p_audit: auditId, p_token: token });
  if (error || !data) return null;
  const parsed = ReportData.safeParse(data);
  return parsed.success ? parsed.data : null;
}

/** Print page opened by the signed-in owner (a preview in their browser). */
export async function getOwnReport(auditId: string): Promise<ReportData | null> {
  const [{ audit, steps }, { checks, fixes }] = await Promise.all([getAudit(auditId), getChecksAndFixes(auditId)]);
  return audit ? { audit, steps, checks, fixes } : null;
}

/** Public: no sign-in. */
export async function getSharedReport(token: string): Promise<SharedReportResponse> {
  try {
    const res = await fetch(`${SUPABASE_URL}/functions/v1/shared-report`, {
      method: 'POST',
      headers: { apikey: SUPABASE_ANON_KEY, 'content-type': 'application/json' },
      body: JSON.stringify({ token }),
    });
    const parsed = SharedReportResponse.safeParse(await res.json().catch(() => null));
    return parsed.success ? parsed.data : { ok: false, code: 'internal', message: errorCopy('internal').message };
  } catch {
    return { ok: false, code: 'internal', message: 'Could not reach the server. Check your connection.' };
  }
}

// Derived from the schema so a new column can't be validated but never fetched.
const AUDIT_COLUMNS = Object.keys(AuditRow.shape).join(',');

export const RUNS_PAGE = 50;

/** One page of the user's runs, newest first, plus the total count. */
export async function listAudits(offset = 0): Promise<{ rows: AuditRow[]; total: number | null }> {
  const { data, error, count } = await supabase
    .from('audits')
    .select(AUDIT_COLUMNS, { count: 'exact' })
    .order('created_at', { ascending: false })
    .range(offset, offset + RUNS_PAGE - 1);
  if (error) throw new Error(error.message);
  return { rows: z.array(AuditRow).parse(data), total: count };
}

/** Every site the user has audited, newest first (aggregated in the database over all runs). */
export async function listSites(): Promise<SiteRow[]> {
  const { data, error } = await supabase.rpc('list_sites');
  if (error) throw new Error(error.message);
  return z.array(SiteRow).parse(data ?? []);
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

/** Signed URLs for several stored files in one request; missing or failed paths are left out. */
export async function signedArtifactUrls(paths: string[]): Promise<Map<string, string>> {
  const out = new Map<string, string>();
  if (paths.length === 0) return out;
  const { data, error } = await supabase.storage.from('audit-artifacts').createSignedUrls(paths, 600);
  if (error || !data) return out;
  for (const d of data) if (d.path && d.signedUrl && !d.error) out.set(d.path, d.signedUrl);
  return out;
}

const SiteRun = z.object({ id: z.string().uuid(), input_url: z.string(), score: z.coerce.number().nullable(), status: z.string(), created_at: z.string() });
/** The user's runs, light columns only, for a report's "run N of M" line (RLS: own rows). */
export async function listRunsLite(): Promise<z.infer<typeof SiteRun>[]> {
  const { data, error } = await supabase.from('audits').select('id,input_url,score,status,created_at').order('created_at', { ascending: false }).limit(1000);
  if (error) throw new Error(error.message);
  return z.array(SiteRun).parse(data ?? []);
}

const AdminDay = z.object({ day: z.string(), total: z.coerce.number(), finished: z.coerce.number(), failed: z.coerce.number(), cancelled: z.coerce.number(), ai_usd: z.coerce.number() });
const num = z.coerce.number();
const numOrNull = z.coerce.number().nullable();
export const AdminStats = z.object({
  since: z.string(),
  days: z.array(AdminDay),
  totals: z.object({
    audits: num,
    finished: num,
    failed: num,
    cancelled: num,
    in_progress: num,
    p50_ms: numOrNull,
    p95_ms: numOrNull,
    ai_usd: num,
    users: num,
  }),
  prev: z.object({ audits: num, finished: num, failed: num, p50_ms: numOrNull, ai_usd: num }),
  errors: z.array(z.object({ code: z.string(), count: num })),
  steps: z.array(z.object({ step: z.string(), runs: num, avg_ms: numOrNull, p95_ms: numOrNull, failed: num, retried: num, top_error: z.string().nullable() })),
  ai: z.object({
    answers: num,
    unsure: num,
    flags: num,
    by_check: z.array(z.object({ check_id: z.string(), answers: num, unsure: num, flags: num })),
  }),
  budget: z.object({ today_usd: num, limit_usd: numOrNull }),
  queue: z.object({ waiting: num, running: num, oldest_wait_s: numOrNull, stale: num }),
  workers: z.array(z.object({ worker_id: z.string(), last_seen_at: z.string(), concurrency: numOrNull, version: z.string().nullable() })),
  recent: z.array(
    z.object({ id: z.string(), input_url: z.string(), status: z.string(), score: numOrNull, duration_ms: numOrNull, error_code: z.string().nullable(), created_at: z.string() }),
  ),
});
export type AdminStats = z.infer<typeof AdminStats>;

/** Private stats for /admin/stats. 'forbidden' unless the caller is in app_admins. */
export async function adminStats(days: number): Promise<AdminStats | 'forbidden'> {
  const { data, error } = await supabase.rpc('admin_stats', { p_days: days });
  if (error) {
    if (/forbidden/.test(error.message)) return 'forbidden';
    throw new Error(error.message);
  }
  return AdminStats.parse(data);
}
