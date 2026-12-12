import { type CheckResultRow, type FixRow, type FlagRow } from '@second-look/shared';
import { useEffect, useState } from 'react';
import { Link, Navigate, useNavigate, useParams, useSearchParams } from 'react-router';
import { ReportBody } from '../components/ReportBody.tsx';
import { createAudit, createShareLink, getChecksAndFixes, listFlags, listRunsLite, signedArtifactUrl, TERMINAL } from '../lib/api.ts';
import { siteLabel } from '../lib/home.ts';
import { useQuota } from '../lib/quota.tsx';
import { siteHistory, type History } from '../lib/report.ts';
import { useLiveAudit } from '../lib/useAudit.ts';

export function Report() {
  const { id = '' } = useParams();
  const [params] = useSearchParams();
  const { audit, steps, loading, error } = useLiveAudit(id);
  const { remaining, refresh } = useQuota();
  const [shot, setShot] = useState<string | null>(null);
  const [checks, setChecks] = useState<CheckResultRow[]>([]);
  const [fixes, setFixes] = useState<FixRow[]>([]);
  const [flags, setFlags] = useState<Map<string, FlagRow>>(new Map());
  const [history, setHistory] = useState<History | null>(null);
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
    refresh();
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
  useEffect(() => {
    if (!audit) return;
    const key = siteLabel(audit.input_url);
    listRunsLite().then(
      (runs) => setHistory(siteHistory(id, runs.filter((r) => siteLabel(r.input_url) === key))),
      () => setHistory(null),
    );
  }, [id, audit?.input_url]); // eslint-disable-line react-hooks/exhaustive-deps

  if (loading) return <p aria-busy="true" className="mx-auto max-w-[1280px] px-5 py-10 text-muted sm:px-10">Loading report…</p>;
  if (error && !audit) return <p role="alert" className="mx-auto max-w-[1280px] px-5 py-10 text-fail sm:px-10">Couldn't load this report. {error}</p>;
  if (!audit) {
    return (
      <main className="mx-auto max-w-[1280px] px-5 py-10 sm:px-10">
        <p>We couldn't find that audit.</p>
        <Link to="/audits" className="mt-3 inline-block font-medium">Back to your audits →</Link>
      </main>
    );
  }
  if (!TERMINAL.has(audit.status)) return <Navigate to={`/audits/${id}/running`} replace />;

  const finished = audit.status === 'complete' || audit.status === 'partial';
  const exportButton = finished && audit.pdf_path && (
    <button type="button" onClick={() => void onExportPdf(audit.pdf_path as string)} disabled={pdf.busy} aria-busy={pdf.busy} className="btn-solid h-9 px-3.5 text-[13px]">
      {pdf.busy ? 'Opening…' : 'Export PDF'}
    </button>
  );

  return (
    <main className="mx-auto max-w-[1280px] px-5 pb-16 sm:px-10 sm:pb-24">
      <Link to="/audits" className="mt-2 inline-flex items-center gap-2 text-[14px] font-medium">
        <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" aria-hidden="true">
          <path d="M19 12H5M11 18l-6-6 6-6" />
        </svg>
        All audits
      </Link>

      <header className="mt-5 flex flex-wrap items-end justify-between gap-6">
        <div className="min-w-0">
          <p className="eyebrow">{audit.status === 'failed' ? 'Report · failed' : audit.status === 'cancelled' ? 'Report · cancelled' : 'Report'}</p>
          <h1 className="mt-3 break-all font-mono text-[26px] font-medium leading-tight tracking-[-.03em] sm:text-[40px]">{siteLabel(audit.final_url ?? audit.input_url)}</h1>
          <p className="mt-2.5 text-[14px] text-muted">
            Audited {new Date(audit.created_at).toLocaleString('en-GB', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' })}
            {audit.duration_ms !== null && ` · took ${Math.round(audit.duration_ms / 1000)} s`} · {audit.checklist.replace(/_/g, ' ')} checklist
            {history && ` · run ${history.run} of ${history.runs}`}
          </p>
        </div>
        <div className="flex flex-wrap gap-2.5">
          <button
            type="button"
            onClick={() => void onRerun(audit.input_url)}
            disabled={rerun.busy || remaining === 0}
            aria-busy={rerun.busy}
            aria-describedby="rerun-note"
            className="btn-ghost h-11 px-[18px] text-[14px]"
          >
            {rerun.busy ? 'Starting…' : 'Run again'}
          </button>
          {finished && (
            <button type="button" onClick={() => void onShare()} disabled={share.busy} aria-busy={share.busy} className="btn-ghost h-11 px-[18px] text-[14px]">
              <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" aria-hidden="true">
                <path d="M10 14a5 5 0 0 0 7 0l3-3a5 5 0 0 0-7-7l-1 1M14 10a5 5 0 0 0-7 0l-3 3a5 5 0 0 0 7 7l1-1" />
              </svg>
              {share.busy ? 'Creating link…' : 'Share link'}
            </button>
          )}
          {finished &&
            (audit.pdf_path ? (
              <button type="button" onClick={() => void onExportPdf(audit.pdf_path as string)} disabled={pdf.busy} aria-busy={pdf.busy} className="btn-solid h-11 px-5 text-[14px]">
                <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" aria-hidden="true">
                  <path d="M12 4v11M7 10l5 5 5-5M5 20h14" />
                </svg>
                {pdf.busy ? 'Opening…' : 'Export PDF'}
              </button>
            ) : (
              <span className="self-center text-[13px] text-muted" title="PDFs are made when an audit finishes. Audits from before this feature have none: run again to get one.">
                No PDF for this audit
              </span>
            ))}
        </div>
      </header>
      <p id="rerun-note" className="sr-only">
        Run again starts a fresh audit and uses one of today's audits.
      </p>
      {remaining === 0 && <p className="mt-3 text-[13.5px] text-warn">You've used today's audits, so Run again is off until midnight UTC.</p>}
      {rerun.error && <p role="alert" className="mt-3 text-fail">{rerun.error}</p>}
      {share.error && <p role="alert" className="mt-3 text-fail">{share.error}</p>}
      {pdf.error && <p role="alert" className="mt-3 text-fail">{pdf.error}</p>}
      {share.url && (
        <p role="status" className="mt-3 text-[13.5px] text-muted">
          {share.copied ? 'Link copied. ' : 'Copy this link: '}Anyone with it can read this report, without your account details.{' '}
          <a href={share.url} className="break-all font-mono">
            {share.url}
          </a>
        </p>
      )}
      {params.get('cached') && (
        <p role="status" className="mt-4 rounded-2xl border border-white/10 bg-white/[.03] p-3.5 text-[13.5px] text-muted">
          You audited this address in the last 24 hours, so this is that result. No audit was used.
        </p>
      )}

      {audit.status === 'cancelled' ? (
        <section className="card mt-8 p-6 sm:p-8">
          <p className="text-[18px] font-medium">This audit was cancelled before it finished.</p>
          <p className="mt-2 text-muted">Nothing was scored. Run it again to get a full report.</p>
        </section>
      ) : (
        <ReportBody
          audit={audit}
          steps={steps}
          checks={checks}
          fixes={fixes}
          shot={shot}
          showAll={params.get('markers') === 'all'}
          flags={flags}
          onFlagChange={onFlagChange}
          history={history}
          stickyAction={exportButton || undefined}
        />
      )}
    </main>
  );
}
