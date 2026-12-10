import type { SharedReportResponse } from '@second-look/shared';
import { useEffect, useState } from 'react';
import { useParams } from 'react-router';
import { ReportBody } from '../components/ReportBody.tsx';
import { getSharedReport } from '../lib/api.ts';

/** /r/:shareToken — a public, read-only report. No account data; never indexed. */
export function Shared() {
  const { shareToken = '' } = useParams();
  const [res, setRes] = useState<SharedReportResponse | null>(null);

  useEffect(() => {
    const meta = document.createElement('meta');
    meta.name = 'robots';
    meta.content = 'noindex, nofollow';
    document.head.appendChild(meta);
    return () => meta.remove();
  }, []);
  useEffect(() => {
    void getSharedReport(shareToken).then(setRes);
  }, [shareToken]);

  if (!res) return <p aria-busy="true" className="p-8 text-muted">Loading report…</p>;
  if (!res.ok) {
    return (
      <main className="p-8">
        <h1 className="text-2xl">Report not available</h1>
        <p role="alert" className="mt-2 text-muted">{res.message}</p>
      </main>
    );
  }
  const { audit, steps, checks, fixes } = res.report;
  return (
    <main className="mx-auto max-w-5xl p-6">
      <header>
        <p className="font-mono text-xs uppercase tracking-wider text-dim">Shared report · read-only</p>
        <h1 className="mt-1 break-all font-mono text-2xl">{audit.final_url ?? audit.input_url}</h1>
        <p className="mt-1 font-mono text-xs uppercase tracking-wider text-dim">
          {new Date(audit.created_at).toLocaleString()}
          {audit.duration_ms !== null && ` · ${(audit.duration_ms / 1000).toFixed(1)}s`}
        </p>
      </header>
      <ReportBody audit={audit} steps={steps} checks={checks} fixes={fixes} shot={res.screenshotUrl} />
    </main>
  );
}
