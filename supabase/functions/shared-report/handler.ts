/**
 * POST /shared-report — public, no sign-in. Body: { token }.
 * Returns the one report that share token points at (via get_shared_report,
 * which already drops user_id, share_token, html_path and AI cost fields),
 * plus a 1-hour signed URL for its screenshot, since the bucket is private.
 * Runtime-agnostic: index.ts wires it to Deno; tests call it from Node.
 */
export interface SharedReportDeps {
  /** get_shared_report(token): the report JSON, or null. */
  load(token: string): Promise<Record<string, unknown> | null>;
  /** Signed URL for a private storage path, or null. */
  sign(path: string): Promise<string | null>;
  allowedOrigin: string;
}

const TOKEN = /^[A-Za-z0-9_-]{32,128}$/;

export async function handleSharedReport(req: Request, deps: SharedReportDeps): Promise<Response> {
  const cors = {
    'access-control-allow-origin': deps.allowedOrigin,
    'access-control-allow-methods': 'POST, OPTIONS',
    'access-control-allow-headers': 'authorization, content-type, apikey, x-client-info',
    'access-control-max-age': '86400',
    vary: 'origin',
  };
  const json = (status: number, body: unknown) =>
    new Response(JSON.stringify(body), { status, headers: { ...cors, 'content-type': 'application/json', 'x-robots-tag': 'noindex' } });
  const notFound = () => json(404, { ok: false, code: 'not_found', message: "This share link doesn't exist or was removed." });

  if (req.method === 'OPTIONS') return new Response(null, { status: 204, headers: cors });
  if (req.method !== 'POST') return json(405, { ok: false, code: 'method_not_allowed', message: 'Use POST.' });

  let token: unknown;
  try {
    const raw = await req.text();
    if (raw.length > 512) return notFound();
    token = (JSON.parse(raw) as { token?: unknown }).token;
  } catch {
    return notFound();
  }
  if (typeof token !== 'string' || !TOKEN.test(token)) return notFound();

  try {
    const report = await deps.load(token);
    if (!report) return notFound();
    const audit = { ...(report['audit'] as Record<string, unknown>) };
    const path = typeof audit['screenshot_path'] === 'string' ? (audit['screenshot_path'] as string) : null;
    const screenshotUrl = path ? await deps.sign(path) : null;
    // Storage paths contain the owner's user id: never send them.
    delete audit['screenshot_path'];
    delete audit['pdf_path'];
    return json(200, { ok: true, report: { ...report, audit }, screenshotUrl });
  } catch {
    return json(500, { ok: false, code: 'internal', message: 'Something went wrong on our side.' });
  }
}
