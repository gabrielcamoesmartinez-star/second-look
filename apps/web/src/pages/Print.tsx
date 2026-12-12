import { CATEGORY_LABELS, type ReportData, type ScoreCategory } from '@second-look/shared';
import { useEffect, useState } from 'react';
import { useParams, useSearchParams } from 'react-router';
import { getOwnReport, getPrintReport } from '../lib/api.ts';
import { useAuth } from '../lib/auth.tsx';
import { BOOKING_URL } from '../lib/supabase.ts';

/**
 * /audits/:id/print — the PDF. White, A4: lockup, score, summary, top 3 fixes and,
 * if BOOKING_URL is set, a booking box. The worker opens it with ?t=<print token>
 * and waits for [data-print-ready]; the owner can open it signed in as a preview.
 */
export function Print() {
  const { id = '' } = useParams();
  const [params] = useSearchParams();
  const token = params.get('t');
  const { session, loading } = useAuth();
  const [data, setData] = useState<ReportData | null>(null);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    const prev = document.body.className;
    document.body.className = 'bg-white text-black';
    return () => {
      document.body.className = prev;
    };
  }, []);
  useEffect(() => {
    if (token) void getPrintReport(id, token).then((d) => (d ? setData(d) : setFailed(true)));
    else if (!loading && session) void getOwnReport(id).then((d) => (d ? setData(d) : setFailed(true)), () => setFailed(true));
    else if (!loading) setFailed(true);
  }, [id, token, session, loading]);

  if (failed) return <p data-print-error="true" className="p-8">This report isn't available for printing.</p>;
  if (!data) return <p className="p-8">Preparing the PDF…</p>;

  const { audit, fixes } = data;
  const breakdown = audit.category_scores?.breakdown;
  const site = (audit.final_url ?? audit.input_url).replace(/^https?:\/\//, '').replace(/\/$/, '');
  const top = fixes.slice(0, 3);

  return (
    <main data-print-ready="true" className="mx-auto w-full max-w-[174mm] bg-white px-6 py-8 text-[11pt] leading-relaxed text-black print:max-w-none print:px-0.5 print:py-0">
      <style>{':root { color-scheme: light; } @page { size: A4; margin: 18mm 20mm 16mm; } html, body { background: #fff; margin: 0; }'}</style>

      <header className="flex flex-wrap items-baseline justify-between gap-x-6 gap-y-1 border-b border-black/20 pb-3">
        <p className="text-[13pt] font-medium">
          Second Look <span className="text-black/50">·</span> <span className="font-mono text-[9pt] uppercase tracking-wider">by GC Studio</span>
        </p>
        <p className="font-mono text-[9pt] text-black/60">{new Date(audit.created_at).toLocaleDateString('en-GB', { day: 'numeric', month: 'long', year: 'numeric' })}</p>
      </header>

      <section className="mt-6">
        <p className="font-mono text-[9pt] uppercase tracking-wider text-black/60">Website review</p>
        <h1 className="mt-1 break-all font-mono text-[16pt]">{site}</h1>
      </section>

      <section className="mt-6 flex items-end gap-8" aria-label="Score">
        <div>
          <p className="font-mono text-[9pt] uppercase tracking-wider text-black/60">Overall</p>
          <p className="font-mono text-[40pt] leading-none">
            {audit.score ?? '—'}
            <span className="text-[14pt] text-black/50">/100</span>
          </p>
        </div>
        <dl className="grid flex-1 grid-cols-4 gap-3">
          {(['enquiry', 'local_visibility', 'performance', 'accessibility'] as ScoreCategory[]).map((k) => {
            const c = breakdown?.categories[k];
            return (
              <div key={k} className="border-l border-black/20 pl-3">
                <dt className="text-[8.5pt] text-black/60">{CATEGORY_LABELS[k]}</dt>
                <dd className="font-mono text-[15pt]">{c?.score ?? '—'}</dd>
                {(c?.score === null || c === undefined) && <dd className="text-[8pt] text-black/50">Not measured</dd>}
              </div>
            );
          })}
        </dl>
      </section>

      {audit.summary && (
        <section className="mt-8 break-inside-avoid">
          <h2 className="text-[13pt] font-medium">In plain English</h2>
          <div className="mt-2 space-y-2">
            {audit.summary.split('\n\n').map((p, i) => (
              <p key={i}>{p}</p>
            ))}
          </div>
        </section>
      )}

      <section className="mt-8">
        <h2 className="text-[13pt] font-medium">{top.length === 0 ? 'What to change' : top.length === 1 ? 'The change that matters most' : `The ${top.length} changes that matter most`}</h2>
        {top.length === 0 ? (
          <p className="mt-2 text-black/70">Nothing to fix from these checks.</p>
        ) : (
          <ol className="mt-3 space-y-4">
            {top.map((f) => (
              <li key={f.rank} className="break-inside-avoid border-l-2 border-black pl-4">
                <h3 className="font-medium"><span className="mr-2 font-mono text-black/50">{f.rank}</span>{f.title}</h3>
                <p className="mt-1 text-black/75">{f.why}</p>
                <p className="mt-1 text-[9.5pt] text-black/60">Evidence: {f.evidence}</p>
              </li>
            ))}
          </ol>
        )}
      </section>

      {BOOKING_URL && (
        <section className="mt-10 break-inside-avoid border border-black p-5">
          <h2 className="text-[13pt] font-medium">Want these fixed?</h2>
          <p className="mt-1 text-black/75">Book a short call and we'll go through them with you.</p>
          <a href={BOOKING_URL} className="mt-2 inline-block break-all font-mono text-[10pt] underline">{BOOKING_URL}</a>
        </section>
      )}
    </main>
  );
}
