import { CATEGORY_LABELS, type ReportData, type ScoreCategory } from '@second-look/shared';
import { useEffect, useState } from 'react';
import { useParams, useSearchParams } from 'react-router';
import { getOwnReport, getPrintReport } from '../lib/api.ts';
import { useAuth } from '../lib/auth.tsx';
import { BOOKING_URL } from '../lib/supabase.ts';
import { byCheckOrder, checkName, EFFORT_WORDS, shownResult } from '../lib/report.ts';
import { siteLabel } from '../lib/home.ts';

/**
 * /audits/:id/print — the PDF. White, A4. Page 1 is the summary (lockup, score, plain-English
 * summary, top 3 fixes and, if BOOKING_URL is set, a booking box); then every fix and the
 * enquiry checklist. The worker opens it with ?t=<print token> and waits for [data-print-ready];
 * the owner can open it signed in as a preview.
 */

const INK = '#121417';
const SOFT = '#3B414C';
const MUTED = '#4F5663';
const LINE = '#E2E2DC';
const CATS: ScoreCategory[] = ['enquiry', 'local_visibility', 'performance', 'accessibility'];
const IMPACT: Record<string, string> = { high: 'High impact', medium: 'Medium impact', low: 'Low impact' };
const RESULT = {
  pass: { label: 'Pass', color: '#1F7A3D' },
  fail: { label: 'Fail', color: '#B3361B' },
  unsure: { label: 'Unsure', color: '#8A5A00' },
  not_applicable: { label: 'N/A', color: '#6B6B66' },
} as const;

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

  const { audit, fixes, checks } = data;
  const breakdown = audit.category_scores?.breakdown;
  const url = audit.final_url ?? audit.input_url;
  const site = siteLabel(url);
  const date = new Date(audit.created_at).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' });
  const top = fixes.slice(0, 3);
  const sorted = [...checks].sort(byCheckOrder);

  return (
    <div data-print-ready="true" data-site={site} className="pdf mx-auto bg-white font-sans" style={{ color: INK, fontSize: '10.5pt', lineHeight: 1.5 }}>
      <style>{`
        :root { color-scheme: light; }
        @page { size: A4; margin: 15mm 16mm 14mm; }
        html, body { background: #fff; margin: 0; }
        .pdf { max-width: 178mm; padding: 10mm 0; }
        @media print { .pdf { max-width: none; padding: 0; } }
        .pdf * { -webkit-print-color-adjust: exact; print-color-adjust: exact; }
        .avoid { break-inside: avoid; }
        .new-page { break-before: page; }
      `}</style>

      {/* Page 1 */}
      <section className="flex flex-col gap-[22px]">
        <Lockup date={date} />

        <div className="flex flex-col gap-1 pt-2">
          <span className="text-[10pt]" style={{ color: MUTED }}>Prepared for</span>
          <h1 className="m-0 break-words text-[28pt] font-medium leading-[1.1] tracking-[-.045em]">{site}</h1>
          <span className="break-all font-mono text-[9.5pt]" style={{ color: SOFT }}>{url}</span>
        </div>

        <div className="avoid flex gap-3.5">
          <div className="flex w-[52mm] shrink-0 flex-col gap-1 rounded-2xl p-5 text-white" style={{ background: INK }}>
            <span className="text-[9.5pt]" style={{ color: '#B9BCC3' }}>Overall score</span>
            <span className="text-[44pt] font-semibold leading-none">
              {audit.score ?? '—'}
              <span className="text-[14pt] font-normal" style={{ color: '#B9BCC3' }}> / 100</span>
            </span>
          </div>
          <dl className="m-0 grid flex-1 grid-cols-2 gap-2.5">
            {CATS.map((k) => {
              const s = breakdown?.categories[k]?.score ?? null;
              return (
                <div key={k} className="flex items-baseline justify-between rounded-xl border px-3.5 py-3" style={{ borderColor: LINE }}>
                  <dt className="text-[10pt]">{CATEGORY_LABELS[k]}</dt>
                  <dd className="m-0 text-[16pt] font-semibold">{s ?? <span className="text-[9pt] font-normal" style={{ color: MUTED }}>Not measured</span>}</dd>
                </div>
              );
            })}
          </dl>
        </div>

        {audit.summary && (
          <div className="flex flex-col gap-2">
            <h2 className="m-0 text-[14pt] font-medium tracking-[-.03em]">
              What this <em className="font-serif text-[1.1em] font-normal italic" style={{ color: '#5A5F68' }}>means</em>
            </h2>
            {audit.summary.split('\n\n').map((p, i) => (
              <p key={i} className="m-0">
                {p}
              </p>
            ))}
          </div>
        )}

        <div className="flex flex-col gap-2.5">
          <h2 className="m-0 text-[14pt] font-semibold tracking-[-.02em]">
            {top.length === 0 ? 'What to change' : top.length === 1 ? 'The change that matters most' : `The ${top.length} changes that matter most`}
          </h2>
          {top.length === 0 ? (
            <p className="m-0" style={{ color: SOFT }}>
              Nothing to fix from these checks.
            </p>
          ) : (
            <ol className="m-0 flex list-none flex-col gap-2 p-0">
              {top.map((f) => (
                <li key={f.rank} className="avoid flex gap-3.5 rounded-xl border px-4 py-3" style={{ borderColor: LINE }}>
                  <span className="text-[14pt] font-semibold leading-tight" style={{ color: MUTED }}>
                    {f.rank}
                  </span>
                  <div className="flex flex-col gap-0.5">
                    <strong className="font-semibold">{f.title}</strong>
                    <span className="text-[9.5pt]" style={{ color: SOFT }}>
                      {f.why}
                    </span>
                  </div>
                </li>
              ))}
            </ol>
          )}
          {fixes.length > 0 && (
            <p className="m-0 text-[9pt]" style={{ color: MUTED }}>
              {fixes.length === 1 ? 'The fix' : `All ${fixes.length} fixes`}, with what we found, and the full checklist come after this page.
            </p>
          )}
        </div>

        {BOOKING_URL && (
          <div className="avoid flex items-center justify-between gap-5 rounded-2xl px-6 py-5" style={{ background: '#F5F5F1' }}>
            <div className="flex flex-col gap-0.5">
              <strong className="text-[13pt] font-semibold">Want these fixed?</strong>
              <span className="text-[9.5pt]" style={{ color: SOFT }}>
                Book a short call and we'll walk through the report together.
              </span>
            </div>
            <a
              href={BOOKING_URL}
              className="whitespace-nowrap rounded-lg border bg-white px-3 py-2 font-mono text-[9pt] no-underline"
              style={{ color: INK, borderColor: '#D5D5CE' }}
            >
              {BOOKING_URL.replace(/^https?:\/\//, '')}
            </a>
          </div>
        )}
      </section>

      {/* Page 2+: every fix, then the checklist */}
      {(fixes.length > 0 || sorted.length > 0) && (
        <section className="new-page flex flex-col gap-[22px]">
          <Lockup date={date} site={site} />

          {fixes.length > 0 && (
            <div className="flex flex-col gap-2.5">
              <h2 className="m-0 text-[14pt] font-semibold tracking-[-.02em]">
                {fixes.length === 1 ? 'The fix, in full' : `All ${fixes.length} fixes, in order`}
              </h2>
              <ol className="m-0 flex list-none flex-col gap-2 p-0">
                {fixes.map((f) => (
                  <li key={f.rank} className="avoid flex gap-3.5 rounded-xl border px-4 py-3" style={{ borderColor: LINE }}>
                    <span className="text-[14pt] font-semibold leading-tight" style={{ color: MUTED }}>
                      {f.rank}
                    </span>
                    <div className="flex min-w-0 flex-col gap-1">
                      <strong className="font-semibold">{f.title}</strong>
                      <span className="text-[9.5pt]" style={{ color: SOFT }}>
                        {f.why}
                      </span>
                      <span className="text-[9pt]" style={{ color: MUTED }}>
                        <b className="font-medium" style={{ color: SOFT }}>
                          What we found:
                        </b>{' '}
                        {f.evidence}
                      </span>
                      <span className="mt-0.5 font-mono text-[8pt] uppercase tracking-[.06em]" style={{ color: MUTED }}>
                        {IMPACT[f.impact] ?? f.impact} · {EFFORT_WORDS[f.effort] ?? `Effort ${f.effort}`} · {CATEGORY_LABELS[f.category as ScoreCategory] ?? f.category}
                      </span>
                    </div>
                  </li>
                ))}
              </ol>
            </div>
          )}

          {sorted.length > 0 && (
            <div className="avoid flex flex-col gap-2.5">
              <h2 className="m-0 text-[14pt] font-semibold tracking-[-.02em]">Enquiry checklist</h2>
              <table className="w-full border-collapse text-[9.5pt]">
                <tbody>
                  {sorted.map((c) => {
                    const r = RESULT[shownResult(c)];
                    return (
                      <tr key={c.id} className="avoid border-t align-top" style={{ borderColor: LINE }}>
                        <td className="w-[52mm] py-2 pr-3 font-medium">{checkName(c.check_id)}</td>
                        <td className="w-[16mm] py-2 pr-3 font-mono text-[8.5pt] font-medium uppercase" style={{ color: r.color }}>
                          {r.label}
                        </td>
                        <td className="py-2" style={{ color: SOFT }}>
                          {c.evidence}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
              <p className="m-0 text-[8.5pt]" style={{ color: MUTED }}>
                Checked on a phone-sized screen (390 px wide). "Unsure" means the AI wasn't confident enough to call it, so it isn't counted.
              </p>
            </div>
          )}
        </section>
      )}
    </div>
  );
}

function Lockup({ date, site }: { date: string; site?: string }) {
  return (
    <div className="flex items-center justify-between">
      <div className="flex items-center gap-2.5">
        <svg width="24" height="24" viewBox="0 0 24 24" fill="none" aria-hidden="true">
          <circle cx="9" cy="12" r="7" stroke={INK} strokeWidth="1.6" />
          <circle cx="15" cy="12" r="7" stroke={INK} strokeWidth="1.6" />
          <path d="M12 5.68A7 7 0 0 1 12 18.32A7 7 0 0 1 12 5.68Z" fill={INK} />
        </svg>
        <span className="text-[12pt] font-medium tracking-[-.04em]">
          Second
          <span className="font-serif text-[1.12em] font-normal italic tracking-[-.02em]" style={{ color: '#5A5F68' }}>
            look
          </span>
        </span>
        <span className="border-l pl-2.5 font-mono text-[8pt] tracking-[.06em]" style={{ color: '#5A5F68', borderColor: '#D5D5CE' }}>
          BY GC STUDIO
        </span>
      </div>
      <span className="font-mono text-[9pt]" style={{ color: MUTED }}>
        {site ? `${site} · ` : 'Website enquiry audit · '}
        {date}
      </span>
    </div>
  );
}
