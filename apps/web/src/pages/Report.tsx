import { type CheckResultRow, type FixRow, type FlagRow } from '@second-look/shared';
import { ReportBody } from '../components/ReportBody.tsx';
import { useEffect, useState } from 'react';
import { Navigate, useNavigate, useParams, useSearchParams } from 'react-router';
import { StatusBadge } from '../components/StatusBadge.tsx';
import { createAudit, createShareLink, getChecksAndFixes, listFlags, signedArtifactUrl, TERMINAL } from '../lib/api.ts';
import { useLiveAudit } from '../lib/useAudit.ts';

/** Stage 2 report with plain styling. The designed version (Gauge, AnnotatedScreenshot, sticky bar) is Stage 4. */
export function Report() {
  const { id = '' } = useParams();
  const [params] = useSearchParams();
  const { audit, steps, loading, error } = useLiveAudit(id);
  const [shot, setShot] = useState<string | null>(null);
  const [checks, setChecks] = useState<CheckResultRow[]>([]);
  const [fixes, setFixes] = useState<FixRow[]>([]);
  const [flags, setFlags] = useState<Map<string, FlagRow>>(new Map());
  function onFlagChange(checkResultId: string, f: FlagRow | null) {
    setFlags((prev) => {
      const next = new Map(prev);
      if (f) next.set(checkResultId, f);
      else next.delete(checkResultId);
      return next;
    });
  }
  const navigate = useNavigate();
  const [rerun, setRerun] = useState<{ busy: boolean; error: string | null }>({ busy: false, error: null });
  async function onRerun(url: string) {
    setRerun({ busy: true, error: null });
    const res = await createAudit(url, true);
    if (res.ok) navigate(`/audits/${res.auditId}/running`);
    else setRerun({ busy: false, error: res.message });
  }

  const [share, setShare] = useState<{ busy: boolean; url: string | null; copied: boolean; error: string | null }>({ busy: false, url: null, copied: false, error: null });
  async function onShare() {
    setShare((s) => ({ ...s, busy: true, error: null }));
    const res = await createShareLink(id);
    if (!res.ok) return setShare({ busy: false, url: null, copied: false, error: res.message });
    // Clipboard can be refused (permissions, http); the link is shown either way.
    const copied = await navigator.clipboard.writeText(res.url).then(() => true, () => false);
    setShare({ busy: false, url: res.url, copied, error: null });
  }

  const [pdf, setPdf] = useState<{ busy: boolean; error: string | null }>({ busy: false, error: null });
  async function onExportPdf(path: string) {
    setPdf({ busy: true, error: null });
    const url = await signedArtifactUrl(path);
    setPdf({ busy: false, error: url ? null : "Couldn't open the PDF. Try again." });
    if (url) window.open(url, '_blank', 'noopener');
  }

  useEffect(() => {
    if (audit?.screenshot_path) void signedArtifactUrl(audit.screenshot_path).then(setShot);
  }, [audit?.screenshot_path]);
  useEffect(() => {
    if (audit && TERMINAL.has(audit.status)) {
      void getChecksAndFixes(id).then(({ checks, fixes }) => {
        setChecks(checks);
        setFixes(fixes);
        void listFlags(checks.map((c) => c.id)).then((rows) => setFlags(new Map(rows.map((r) => [r.check_result_id, r]))), () => undefined);
      });
    }
  }, [id, audit?.status]); // eslint-disable-line react-hooks/exhaustive-deps

  if (loading) return <p aria-busy="true" className="p-8 text-muted">Loading report…</p>;
  if (error && !audit) return <p role="alert" className="p-8 text-fail">Couldn't load this report. {error}</p>;
  if (!audit) return <main className="p-8"><p>We couldn't find that audit.</p></main>;
  if (!TERMINAL.has(audit.status)) return <Navigate to={`/audits/${id}/running`} replace />;

  const showAll = params.get('markers') === 'all';

  return (
    <main className="mx-auto max-w-5xl p-6">
      <header className="flex flex-wrap items-baseline justify-between gap-3">
        <div>
          <h1 className="break-all font-mono text-2xl">{audit.final_url ?? audit.input_url}</h1>
          <p className="mt-1 font-mono text-xs uppercase tracking-wider text-dim">
            {new Date(audit.created_at).toLocaleString()}
            {audit.duration_ms !== null && ` · ${(audit.duration_ms / 1000).toFixed(1)}s`}
          </p>
        </div>
        <div className="flex items-center gap-3">
          <StatusBadge status={audit.status} />
          <button
            type="button"
            onClick={() => void onRerun(audit.input_url)}
            disabled={rerun.busy}
            aria-busy={rerun.busy}
            className="rounded border border-line px-3 py-1.5 text-sm disabled:opacity-50"
          >
            {rerun.busy ? 'Starting…' : 'Re-run'}
          </button>
          {(audit.status === 'complete' || audit.status === 'partial') && (
            <button
              type="button"
              onClick={() => void onShare()}
              disabled={share.busy}
              aria-busy={share.busy}
              className="rounded border border-line px-3 py-1.5 text-sm disabled:opacity-50"
            >
              {share.busy ? 'Creating link…' : 'Copy share link'}
            </button>
          )}
          {(audit.status === 'complete' || audit.status === 'partial') &&
            (audit.pdf_path ? (
              <button
                type="button"
                onClick={() => void onExportPdf(audit.pdf_path as string)}
                disabled={pdf.busy}
                aria-busy={pdf.busy}
                className="rounded border border-line px-3 py-1.5 text-sm disabled:opacity-50"
              >
                {pdf.busy ? 'Opening…' : 'Export PDF'}
              </button>
            ) : (
              <span className="text-sm text-dim" title="PDFs are made when an audit finishes. Audits from before this feature have none: re-run to get one.">
                No PDF for this audit
              </span>
            ))}
        </div>
      </header>
      {rerun.error && <p role="alert" className="mt-3 text-fail">{rerun.error}</p>}
      {share.error && <p role="alert" className="mt-3 text-fail">{share.error}</p>}
      {pdf.error && <p role="alert" className="mt-3 text-fail">{pdf.error}</p>}
      {share.url && (
        <p role="status" className="mt-3 text-sm text-muted">
          {share.copied ? 'Link copied. ' : 'Copy this link: '}Anyone with it can read this report, without your account details.{' '}
          <a href={share.url} className="break-all font-mono text-link underline">{share.url}</a>
        </p>
      )}
      <p className="sr-only">Re-run starts a fresh audit and uses one of today's audits.</p>

      {params.get('cached') && (
        <p role="status" className="mt-4 rounded border border-line p-3 text-sm text-muted">
          You audited this address in the last 24 hours, so this is that result. No audit was used.
        </p>
      )}

      <ReportBody audit={audit} steps={steps} checks={checks} fixes={fixes} shot={shot} showAll={showAll} flags={flags} onFlagChange={onFlagChange} />
    </main>
  );
}
