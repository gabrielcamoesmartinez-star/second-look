/**
 * POST /flag-check — the caller flags (or un-flags) a check result on one of their own audits.
 * Runtime-agnostic: index.ts wires it to Deno; tests call it from Node.
 */
import { FlagCheckRequest } from '../_shared/schemas.ts';
import { ERROR_COPY, type ErrorCode } from '../_shared/errors.ts';

export interface FlagCheckDeps {
  getUserId(jwt: string): Promise<string | null>;
  /** Runs flag_check; returns 'flagged', 'removed' or 'not_found'. */
  flag(args: { checkResultId: string; userId: string; note: string | null; remove: boolean }): Promise<string>;
  allowedOrigin: string;
}

// Kept local: each function is deployed on its own.
function corsHeaders(origin: string): Record<string, string> {
  return {
    'access-control-allow-origin': origin,
    'access-control-allow-methods': 'POST, OPTIONS',
    'access-control-allow-headers': 'authorization, content-type, apikey, x-client-info',
    'access-control-max-age': '86400',
    vary: 'origin',
  };
}

export async function handleFlagCheck(req: Request, deps: FlagCheckDeps): Promise<Response> {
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
  if (raw.length > 4096) return fail(413, 'not_found');
  let body: unknown;
  try {
    body = JSON.parse(raw);
  } catch {
    return fail(400, 'not_found');
  }
  const parsed = FlagCheckRequest.safeParse(body);
  if (!parsed.success) return fail(400, 'not_found');

  try {
    const { checkResultId, note, remove } = parsed.data;
    const outcome = await deps.flag({ checkResultId, userId, note: note ?? null, remove });
    if (outcome === 'flagged' || outcome === 'removed') return json(200, { ok: true });
    // Someone else's check looks the same as a missing one.
    return fail(404, 'not_found');
  } catch {
    return fail(500, 'internal');
  }
}
