import type { SharedReportResponse } from '@second-look/shared';
import { useEffect, useState } from 'react';
import { useParams } from 'react-router';
import { ReportBody } from '../components/ReportBody.tsx';
import { siteLabel } from '../lib/home.ts';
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

  if (!res) return <p aria-busy="true" className="mx-auto max-w-[1280px] px-5 py-10 text-muted sm:px-10">Loading report…</p>;
  if (!res.ok) {
    return (
      <main className="mx-auto max-w-[1280px] px-5 py-10 sm:px-10">
        <h1 className="text-[28px] font-medium tracking-[-.03em]">Report not available</h1>
        <p role="alert" className="mt-2 text-muted">{res.message}</p>
      </main>
    );
  }
  const { audit, steps, checks, fixes } = res.report;
  return (
    <main className="mx-auto max-w-[1280px] px-5 pb-16 sm:px-10 sm:pb-24">
      <header className="mt-4">
        <p className="eyebrow">Shared report · read-only</p>
        <h1 className="mt-3 break-all font-mono text-[26px] font-medium leading-tight tracking-[-.03em] sm:text-[40px]">{siteLabel(audit.final_url ?? audit.input_url)}</h1>
        <p className="mt-2.5 text-[14px] text-muted">
          Audited {new Date(audit.created_at).toLocaleString('en-GB', { day: 'numeric', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit' })}
          {audit.duration_ms !== null && ` · took ${Math.round(audit.duration_ms / 1000)} s`} · by Second Look
        </p>
      </header>
      <ReportBody audit={audit} steps={steps} checks={checks} fixes={fixes} shot={res.screenshotUrl} />
    </main>
  );
}
