import { errorCopy, SharedReportResponse } from '@second-look/shared';
import { SUPABASE_ANON_KEY, SUPABASE_URL } from './env.ts';

/** A shared report by its token. Plain fetch, no Supabase client, so the landing page stays light. */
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
