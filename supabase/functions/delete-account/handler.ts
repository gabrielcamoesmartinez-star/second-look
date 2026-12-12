/**
 * POST /delete-account — deletes the caller's account and everything in it.
 * Order: refuse while an audit is running (the worker could still upload files);
 * delete the stored files; then delete the auth user, which cascades to the
 * profile, audits, steps, checks, fixes, flags and queue rows.
 * If the files can't be deleted, the account is kept so nothing is left behind.
 * Runtime-agnostic: index.ts wires it to Deno; tests call it from Node.
 */
import { DeleteAccountRequest } from '../_shared/schemas.ts';
import { ERROR_COPY, type ErrorCode } from '../_shared/errors.ts';

export interface DeleteAccountDeps {
  getUserId(jwt: string): Promise<string | null>;
  hasActiveAudit(userId: string): Promise<boolean>;
  /** Deletes every stored file under "<userId>/". Returns how many were deleted. */
  removeFiles(userId: string): Promise<number>;
  deleteUser(userId: string): Promise<void>;
  allowedOrigin: string;
}

function corsHeaders(origin: string): Record<string, string> {
  return {
    'access-control-allow-origin': origin,
    'access-control-allow-methods': 'POST, OPTIONS',
    'access-control-allow-headers': 'authorization, content-type, apikey, x-client-info',
    'access-control-max-age': '86400',
    vary: 'origin',
  };
}

export async function handleDeleteAccount(req: Request, deps: DeleteAccountDeps): Promise<Response> {
  const cors = corsHeaders(deps.allowedOrigin);
  const json = (status: number, body: unknown) =>
    new Response(JSON.stringify(body), { status, headers: { ...cors, 'content-type': 'application/json' } });
  const fail = (status: number, code: ErrorCode) => json(status, { ok: false, code, message: ERROR_COPY[code].message });

  if (req.method === 'OPTIONS') return new Response(null, { status: 204, headers: cors });
  if (req.method !== 'POST') return json(405, { ok: false, code: 'method_not_allowed', message: 'Use POST.' });

  const jwt = /^Bearer (.+)$/.exec(req.headers.get('authorization') ?? '')?.[1];
  const userId = jwt ? await deps.getUserId(jwt) : null;
  if (!userId) return fail(401, 'unauthorized');

  const raw = await req.text();
  if (raw.length > 1024) return json(413, { ok: false, code: 'bad_request', message: 'Type DELETE to confirm.' });
  let body: unknown;
  try {
    body = JSON.parse(raw);
  } catch {
    body = null;
  }
  if (!DeleteAccountRequest.safeParse(body).success) return json(400, { ok: false, code: 'bad_request', message: 'Type DELETE to confirm.' });

  try {
    if (await deps.hasActiveAudit(userId)) return fail(409, 'audit_running');
    await deps.removeFiles(userId);
    await deps.deleteUser(userId);
    return json(200, { ok: true });
  } catch {
    return fail(500, 'internal');
  }
}
