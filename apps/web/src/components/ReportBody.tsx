import {
  errorCopy,
  type AuditStepRow,
  type CheckResultRow,
  type FixRow,
  type FlagRow,
  type PageSpeedSummary,
  type ScoreCategory,
  type SharedAuditRow,
} from '@second-look/shared';
import type { CSSProperties, ReactNode } from 'react';
import { scoreTone } from '../lib/home.ts';
import { badgeLabel, groupMarkers } from '../lib/markers.ts';
import { useCountUp, useReveal } from '../lib/motion.ts';
import { byCheckOrder, categoryNote, checkName, checkProblem, EFFORT_WORDS, shownResult, unmarkedReason, type History } from '../lib/report.ts';
import { FlagCell } from './FlagCell.tsx';

const TONE_HEX = { pass: '#8FE0A6', warn: '#F5C065', fail: '#FF9B80' } as const;
const CATS: { key: ScoreCategory; label: string }[] = [
  { key: 'enquiry', label: 'Enquiry path' },
  { key: 'local_visibility', label: 'Local visibility' },
  { key: 'performance', label: 'Speed' },
  { key: 'accessibility', label: 'Accessibility' },
];

/** Everything below the report header. Shared by the owner's report and the public share page. */
export function ReportBody({
  audit,
  steps,
  checks,
  fixes,
  shot,
  showAll = false,
  flags,
  onFlagChange,
  history,
  stickyAction,
}: {
  audit: SharedAuditRow;
  steps: AuditStepRow[];
  checks: CheckResultRow[];
  fixes: FixRow[];
  shot: string | null;
  showAll?: boolean;
  /** Owner only: their flags by check result id. Omitted on share pages, which have no Flag column. */
  flags?: Map<string, FlagRow>;
  onFlagChange?: (checkResultId: string, f: FlagRow | null) => void;
  history?: History | null;
  /** Right-hand button of the sticky bar (Export PDF on the owner's report). */
  stickyAction?: ReactNode;
}) {
  const cats = audit.category_scores ?? {};
  const breakdown = cats.breakdown;
  const copy = audit.error_code ? errorCopy(audit.error_code) : null;
  const stepErrors = steps.filter((s) => s.status === 'failed' && s.error_code && s.step !== 'fetch');
  const sorted = [...checks].sort(byCheckOrder);
  const failed = sorted.filter((c) => shownResult(c) === 'fail');
  const marked = sorted.filter((c) => (showAll || shownResult(c) === 'fail') && c.box);
  const fixFor = (checkId: string) => fixes.find((f) => f.check_ids.includes(checkId));
  const site = (audit.final_url ?? audit.input_url).replace(/^https?:\/\//i, '').replace(/^www\./i, '').replace(/\/+$/, '');

  if (audit.status === 'failed') {
    return (
      <section role="alert" className="card mt-8 border-fail/40 p-6 sm:p-8">
        <p className="font-mono text-xs uppercase tracking-[.08em] text-fail">Audit failed</p>
        <p className="mt-3 text-[18px] font-medium">{copy?.message ?? "This audit couldn't finish."}</p>
        {copy?.action && <p className="mt-2 text-muted">{copy.action}</p>}
      </section>
    );
  }

  return (
    <>
      <StickyBar score={audit.score} site={site} fixes={fixes.length} action={stickyAction} />

      {copy && (
        <div role="alert" className="mt-6 rounded-2xl border border-fail/40 bg-fail/[.06] p-4">
          <p className="text-fail">{copy.message}</p>
          <p className="mt-1 text-muted">{copy.action}</p>
        </div>
      )}
      {audit.status === 'partial' && stepErrors.length > 0 && (
        <ul className="mt-6 space-y-1 rounded-2xl border border-warn/30 bg-warn/[.06] p-4 text-sm">
          {stepErrors.map((s) => (
            <li key={s.step} className="text-warn">
              {errorCopy(s.error_code).message}
            </li>
          ))}
        </ul>
      )}

      <section id="scores" aria-label="Scores" className="mt-5 grid scroll-mt-24 gap-4 lg:grid-cols-[360px_1fr]">
        <Gauge score={audit.score} history={history ?? null} weights={breakdown} />
        <div className="grid grid-cols-2 gap-3 sm:gap-3.5">
          {CATS.map((c, i) => {
            const b = breakdown?.categories[c.key];
            const note =
              b?.score === null || b === undefined ? `Not measured${b?.reason ? `: ${b.reason}` : ''}` : categoryNote(c.key, checks, cats);
            return <CategoryCard key={c.key} i={i} label={c.label} score={b?.score ?? null} weight={b ? Math.round(b.effectiveWeight * 100) : null} note={note} />;
          })}
        </div>
      </section>
      {breakdown && breakdown.missing.length > 0 && (
        <p className="mt-2 text-sm text-muted">Some categories couldn't be measured, so the overall score re-weights the others.</p>
      )}

      {audit.summary && (
        <Reveal as="section" id="summary" aria-labelledby="plain-h" className="card mt-5 grid scroll-mt-24 gap-3 p-5 sm:p-8 lg:grid-cols-[260px_1fr] lg:gap-9">
          <div>
            <h2 id="plain-h" className="text-[24px] font-medium tracking-[-.035em]">
              In plain <span className="serif-i text-[1.06em] text-muted">English</span>
            </h2>
            <p className="mt-2 text-[13px] text-muted">Written by AI from the results on this page, never from the site alone. Fixes come from a fixed library.</p>
          </div>
          <div className="max-w-[720px] space-y-3.5 text-[16px] leading-relaxed text-[#e4e4e4] sm:text-[17px]">
            {audit.summary.split('\n\n').map((p, i) => (
              <p key={i}>{p}</p>
            ))}
          </div>
        </Reveal>
      )}

      <Reveal
        as="section"
        id="evidence"
        aria-labelledby="saw-h"
        className="card mt-5 grid scroll-mt-24 items-center gap-6 bg-[radial-gradient(50%_70%_at_18%_50%,rgba(255,155,128,.08),transparent_70%)] p-5 sm:p-8 lg:grid-cols-[300px_1fr] lg:gap-10"
      >
        <figure className="m-0">
          {shot ? (
            <div
              className="mx-auto w-[200px] rounded-[32px] p-[7px] shadow-[0_0_0_1px_rgba(255,255,255,.16),0_40px_100px_rgba(0,0,0,.8)] sm:w-[260px] sm:rounded-[40px] sm:p-[9px]"
              style={{ background: 'linear-gradient(145deg,#4b4b4f,#121214 40%,#2c2c30 70%,#0a0a0b)' }}
            >
              <div
                className="relative overflow-hidden rounded-[26px] sm:rounded-[32px]"
                role="img"
                aria-label={
                  marked.length
                    ? `First mobile screen with ${marked.length} marked element${marked.length === 1 ? '' : 's'}: ${marked.map((c) => checkProblem(c.check_id)).join('; ')}`
                    : 'First mobile screen; nothing is marked on it'
                }
              >
                <img src={shot} alt="" className="block w-full" />
                {groupMarkers(marked).map((g) => {
                  const fail = g.items.some((c) => shownResult(c) === 'fail');
                  return (
                    <div
                      key={g.numbers.join('-')}
                      className={`absolute rounded-[7px] border-2 ${fail ? 'marker-pulse border-fail shadow-[0_0_0_4px_rgba(255,155,128,.2)]' : 'border-pass'}`}
                      style={{ left: `${g.box.x}%`, top: `${g.box.y}%`, width: `${g.box.w}%`, height: `${g.box.h}%` }}
                    >
                      {/* Badge beside the box (left, or right if it hugs the left edge) so it never hides the element. */}
                      <span
                        className={`absolute top-1/2 flex h-[24px] min-w-[24px] -translate-y-1/2 items-center justify-center whitespace-nowrap rounded-full bg-white px-1.5 font-mono text-[11px] text-black shadow-[0_0_12px_rgba(255,155,128,.6)] ${
                          g.box.x > 9 ? 'right-[calc(100%+4px)]' : 'left-[calc(100%+4px)]'
                        }`}
                      >
                        {badgeLabel(g.numbers.map((n) => failed.indexOf(marked[n - 1]!) + 1).filter((n) => n > 0))}
                      </span>
                    </div>
                  );
                })}
              </div>
            </div>
          ) : (
            <p className="text-center text-muted">No screenshot for this audit.</p>
          )}
          {shot && (
            <figcaption className="mt-3.5 text-center font-mono text-[11px] uppercase tracking-[.06em] text-muted">First screen · 390 px wide</figcaption>
          )}
        </figure>
        <div className="min-w-0">
          <p className="eyebrow">Evidence</p>
          <h2 id="saw-h" className="mt-3 text-[24px] font-medium tracking-[-.035em]">
            What the AI <span className="serif-i text-[1.06em] text-muted">saw</span>
          </h2>
          <p className="mt-2 text-[14px] text-muted">What a visitor on a phone sees before scrolling. Failed checks are marked where the element is on screen.</p>
          {failed.length === 0 ? (
            <p className="mt-5 text-pass">No checklist failures.</p>
          ) : (
            <ol className="mt-4">
              {failed.map((c, i) => {
                const fix = fixFor(c.check_id);
                return (
                  <li key={c.id} className="grid grid-cols-[28px_1fr_auto] items-center gap-3.5 border-b border-white/[.06] py-3">
                    <span className="flex h-[26px] w-[26px] items-center justify-center rounded-full border border-fail/50 bg-fail/[.14] font-mono text-xs text-fail" aria-hidden="true">
                      {i + 1}
                    </span>
                    <div className="min-w-0">
                      <p className="text-[15px] font-medium">{checkProblem(c.check_id)}</p>
                      <p className="mt-0.5 text-[13px] text-muted">{c.box ? 'Marked on the screenshot' : unmarkedReason(c.check_id)}</p>
                    </div>
                    {fix && (
                      <a href={`#fix-${fix.rank}`} className="whitespace-nowrap text-[13.5px] font-medium">
                        Fix {fix.rank} →
                      </a>
                    )}
                  </li>
                );
              })}
            </ol>
          )}
          {shot && (audit.capture_refused_count ?? 0) > 0 && (
            <p role="note" className="mt-4 flex gap-2.5 rounded-2xl border border-warn/25 bg-warn/[.06] px-4 py-3.5 text-[13.5px] text-[#d9c08c]">
              <span aria-hidden="true">●</span>
              <span>
                The site refused {audit.capture_refused_count} of its own file{audit.capture_refused_count === 1 ? '' : 's'} while we loaded it, which usually
                means it limits automated visits. Blank areas are a gap in our capture, not necessarily what visitors see.
              </span>
            </p>
          )}
        </div>
      </Reveal>

      <section id="fixes" aria-labelledby="fixes-h" className="mt-11 scroll-mt-24">
        <div className="mb-4 flex flex-wrap items-end justify-between gap-3">
          <h2 id="fixes-h" className="text-[24px] font-medium tracking-[-.035em]">
            Fixes, <span className="serif-i text-[1.06em] text-muted">most impact first</span>
          </h2>
          <span className="text-[14px] text-muted">
            {fixes.length} fix{fixes.length === 1 ? '' : 'es'} · from a fixed library, never invented
          </span>
        </div>
        {fixes.length === 0 ? (
          <p className="text-muted">Nothing to fix from these checks.</p>
        ) : (
          <ol className="flex flex-col gap-3">
            {fixes.map((f, i) => (
              <FixCard key={f.rank} f={f} i={i} />
            ))}
          </ol>
        )}
      </section>

      <section id="checklist" aria-labelledby="checks-h" className="mt-11 scroll-mt-24">
        <div className="mb-4 flex flex-wrap items-end justify-between gap-3">
          <h2 id="checks-h" className="text-[24px] font-medium tracking-[-.035em]">
            Enquiry <span className="serif-i text-[1.06em] text-muted">checklist</span>
          </h2>
          <span className="text-[14px] text-muted">Answers under 70% confidence count as Unsure</span>
        </div>
        <Reveal className="card hidden md:block">
          <table className="w-full text-left text-[14px]">
            <thead className="font-mono text-[11px] uppercase tracking-[.08em] text-muted">
              <tr>
                <th scope="col" className="px-[18px] py-3.5 font-normal">Check</th>
                <th scope="col" className="py-3.5 pr-4 font-normal">Result</th>
                <th scope="col" className="py-3.5 pr-4 font-normal">Confidence</th>
                <th scope="col" className="py-3.5 pr-4 font-normal">What we saw</th>
                <th scope="col" className="py-3.5 pr-4 font-normal">Source</th>
                {flags && <th scope="col" className="py-3.5 pr-[18px] font-normal"><span className="sr-only">Flag</span></th>}
              </tr>
            </thead>
            <tbody>
              {sorted.map((c) => (
                <tr key={c.id} className="border-t border-white/[.06] align-top">
                  <td className="w-[24%] px-[18px] py-3.5 font-medium">{checkName(c.check_id)}</td>
                  <td className="py-3.5 pr-4"><ResultPill r={shownResult(c)} /></td>
                  <td className="py-3.5 pr-4 font-mono">{c.result === 'unsure' && c.confidence === 0 ? '—' : `${Math.round(c.confidence * 100)}%`}</td>
                  <td className="py-3.5 pr-4 text-[13.5px] leading-normal text-[#bdbdbd]">{c.evidence}</td>
                  <td className="whitespace-nowrap py-3.5 pr-4 font-mono text-xs text-dim">{c.source}</td>
                  {flags && onFlagChange && (
                    <td className="py-3 pr-[18px]">
                      <FlagCell checkResultId={c.id} checkName={checkName(c.check_id)} flag={flags.get(c.id)} onChange={(f) => onFlagChange(c.id, f)} />
                    </td>
                  )}
                </tr>
              ))}
            </tbody>
          </table>
        </Reveal>
        <ul className="space-y-2.5 md:hidden">
          {sorted.map((c) => (
            <li key={c.id} className="card px-4 py-3.5">
              <div className="flex items-start justify-between gap-3">
                <p className="font-medium">{checkName(c.check_id)}</p>
                <ResultPill r={shownResult(c)} />
              </div>
              <p className="mt-1.5 font-mono text-xs text-dim">
                {c.result === 'unsure' && c.confidence === 0 ? 'No confidence: not applicable' : `Confidence ${Math.round(c.confidence * 100)}%`} · {c.source}
              </p>
              <p className="mt-2 text-[14px] leading-normal text-[#bdbdbd]">{c.evidence}</p>
              {flags && onFlagChange && (
                <div className="mt-2.5">
                  <FlagCell checkResultId={c.id} checkName={checkName(c.check_id)} flag={flags.get(c.id)} onChange={(f) => onFlagChange(c.id, f)} />
                </div>
              )}
            </li>
          ))}
        </ul>
        {flags && <p className="mt-3 text-[13px] text-muted">Think an answer is wrong? Flag it. Flags go into the test set the checklist is measured against.</p>}
      </section>

      {(cats.seo || cats.performance || cats.accessibility) && (
        <section id="details" aria-labelledby="details-h" className="mt-11 scroll-mt-24">
          <div className="mb-4 flex flex-wrap items-end justify-between gap-3">
            <h2 id="details-h" className="text-[24px] font-medium tracking-[-.035em]">
              The <span className="serif-i text-[1.06em] text-muted">details</span>
            </h2>
            <span className="text-[14px] text-muted">Measured, not judged by AI</span>
          </div>
          <div className="grid gap-3.5 lg:grid-cols-3">
            {cats.seo && (
              <DetailCard i={0} title="Search basics" value={`${cats.seo.checks.filter((c) => c.result === 'pass').length}/${cats.seo.checks.length}`} tone={scoreTone(cats.seo.score)}>
                {cats.seo.checks.map((c) => (
                  <li key={c.id} className="flex items-start gap-2.5 border-t border-white/[.06] py-2.5">
                    <ResultPill r={c.result === 'pass' ? 'pass' : 'fail'} />
                    <span>
                      <span className="block text-[13.5px] text-[#d6d6d6]">{c.label}</span>
                      <span className="block text-[12.5px] text-dim">{c.detail}</span>
                    </span>
                  </li>
                ))}
              </DetailCard>
            )}
            <AuditCard i={1} title="Speed · mobile" summary={cats.performance} />
            <AuditCard i={2} title="Accessibility" summary={cats.accessibility} issuesOnly />
          </div>
        </section>
      )}
    </>
  );
}

function StickyBar({ score, site, fixes, action }: { score: number | null; site: string; fixes: number; action?: ReactNode }) {
  const tone = score === null ? null : scoreTone(score);
  return (
    <div className="sticky top-2 z-10 mt-6 flex items-center gap-5 rounded-2xl border border-white/10 bg-[#0c0c0e] py-2.5 pl-[18px] pr-3 shadow-[0_10px_30px_rgba(0,0,0,.4)]">
      <span className={`font-mono text-[22px] font-medium ${tone ? ({ pass: 'text-pass', warn: 'text-warn', fail: 'text-fail' } as const)[tone] : 'text-[#777]'}`}>
        {score ?? '—'}
        <small className="text-xs text-[#8f8f8f]">/100</small>
      </span>
      <span className="hidden truncate font-mono text-[13px] text-[#d6d6d6] lg:inline">{site}</span>
      <nav aria-label="Report sections" className="hidden flex-1 gap-[18px] text-[13.5px] md:flex">
        <a href="#scores">Scores</a>
        <a href="#summary">Summary</a>
        <a href="#evidence">What the AI saw</a>
        <a href="#fixes">Fixes · {fixes}</a>
        <a href="#checklist">Checklist</a>
        <a href="#details">Details</a>
      </nav>
      <span className="ml-auto md:ml-0">{action}</span>
    </div>
  );
}

export function Gauge({ score, history, weights }: { score: number | null; history: History | null; weights: { categories: Record<string, { effectiveWeight: number }> } | undefined }) {
  const [ref, shown] = useReveal<HTMLDivElement>();
  const n = useCountUp(score ?? 0, shown);
  const tone = score === null ? null : scoreTone(score);
  const color = tone ? TONE_HEX[tone] : '#777';
  const N = 44;
  const lit = score === null ? 0 : Math.round((score / 100) * N);
  const ticks = Array.from({ length: N }, (_, i) => {
    const a = Math.PI + (Math.PI * i) / (N - 1);
    return { d: `M${(100 + 70 * Math.cos(a)).toFixed(1)} ${(100 + 70 * Math.sin(a)).toFixed(1)}L${(100 + 84 * Math.cos(a)).toFixed(1)} ${(100 + 84 * Math.sin(a)).toFixed(1)}`, on: i < lit };
  });
  const w = (k: string) => (weights?.categories[k] ? `${Math.round(weights.categories[k]!.effectiveWeight * 100)}%` : '—');
  return (
    <div
      ref={ref}
      data-shown={shown}
      className="rounded-[22px] border border-white/[.12] p-6"
      style={{ background: `radial-gradient(80% 70% at 50% 60%, ${color}1a, transparent 70%), linear-gradient(160deg,#18181b,#0a0a0b)` }}
    >
      <div className="flex justify-between font-mono text-[11px] uppercase tracking-[.06em] text-muted">
        <span>Overall</span>
        <span>out of 100</span>
      </div>
      <svg viewBox="0 0 200 112" className="mx-auto mb-1.5 mt-3.5 block w-full max-w-[290px]" role="img" aria-label={`Overall score ${score ?? 'not available'} out of 100`}>
        {ticks.map((t, i) =>
          t.on ? (
            <path
              key={i}
              d={t.d}
              stroke={color}
              strokeWidth={3}
              strokeLinecap="round"
              className={shown ? 'gauge-tick' : 'opacity-0'}
              style={{ '--i': i, filter: `drop-shadow(0 0 5px ${color}88)` } as CSSProperties}
            />
          ) : (
            <path key={i} d={t.d} stroke="#2a2a2e" strokeWidth={3} strokeLinecap="round" />
          ),
        )}
        <text x="100" y="96" textAnchor="middle" fill={color} fontFamily="IBM Plex Mono, monospace" fontWeight={500} fontSize={44} letterSpacing={-2}>
          {score === null ? '—' : n}
        </text>
      </svg>
      {history && (
        <p className="flex justify-center gap-2 text-[13px] text-muted">
          {history.delta !== null && history.delta !== 0 && (
            <b className={`font-mono font-medium ${history.delta > 0 ? 'text-pass' : 'text-fail'}`}>
              {history.delta > 0 ? '▲' : '▼'} {Math.abs(history.delta)}
            </b>
          )}
          {history.delta !== null && history.delta !== 0 ? 'since first run · ' : ''}run {history.run} of {history.runs}
        </p>
      )}
      <p className="mt-3.5 text-center text-[13px] text-muted">
        Enquiry path {w('enquiry')} · local visibility {w('local_visibility')} · speed {w('performance')} · accessibility {w('accessibility')}
      </p>
    </div>
  );
}

function CategoryCard({ i, label, score, weight, note }: { i: number; label: string; score: number | null; weight: number | null; note: string }) {
  const [ref, shown] = useReveal<HTMLDivElement>();
  const n = useCountUp(score ?? 0, shown);
  const tone = score === null ? null : scoreTone(score);
  return (
    <div ref={ref} data-shown={shown} className="reveal rounded-[18px] border border-white/[.09] bg-surface p-3.5 sm:px-5 sm:py-[18px]" style={{ '--i': i } as CSSProperties}>
      <p className="flex justify-between text-[14px] font-medium sm:text-[15px]">
        {label}
        {weight !== null && <span className="hidden font-mono text-[11px] font-normal tracking-[.04em] text-dim sm:inline">weight {weight}%</span>}
      </p>
      <p className="mt-1.5 font-mono text-[30px] font-medium leading-none tracking-[-.04em] sm:text-[38px]" style={{ color: tone ? TONE_HEX[tone] : '#777' }} aria-label={score === null ? 'Not measured' : `${score} out of 100`}>
        {score === null ? '—' : n}
      </p>
      <div className="mt-3 h-[5px] overflow-hidden rounded bg-[#1d1d20]" aria-hidden="true">
        <div className="grow-bar h-full rounded" style={{ width: `${Math.max(score ?? 0, 1)}%`, background: tone ? TONE_HEX[tone] : '#555' }} />
      </div>
      <p className="mt-2.5 text-[12px] text-muted sm:text-[13px]">{note}</p>
    </div>
  );
}

function FixCard({ f, i }: { f: FixRow; i: number }) {
  const [ref, shown] = useReveal<HTMLLIElement>();
  const top = f.rank === 1;
  const impact = { high: 'bg-fail/[.12] text-fail', medium: 'bg-warn/[.12] text-warn', low: 'bg-white/[.07] text-[#c8c8c8]' }[f.impact];
  const cat = { enquiry: 'Enquiry path', local_visibility: 'Local visibility', performance: 'Speed', accessibility: 'Accessibility' }[f.category as ScoreCategory] ?? f.category;
  return (
    <li
      ref={ref}
      id={`fix-${f.rank}`}
      data-shown={shown}
      className={`reveal grid scroll-mt-24 grid-cols-[34px_1fr] gap-3 rounded-[18px] border p-[18px] sm:grid-cols-[48px_1fr_240px] sm:gap-5 sm:px-6 sm:py-[22px] ${
        top ? 'border-fail/30 bg-[radial-gradient(60%_120%_at_0%_0%,rgba(255,155,128,.07),transparent_60%)] bg-surface' : 'border-white/[.09] bg-surface'
      }`}
      style={{ '--i': Math.min(i, 4) } as CSSProperties}
    >
      <span className={`font-mono text-[22px] font-medium leading-none sm:text-[28px] ${top ? 'text-fail' : 'text-dim'}`}>{f.rank}</span>
      <div className="min-w-0">
        <h3 className="text-[17px] font-medium tracking-[-.01em]">{f.title}</h3>
        <p className="mt-1.5 text-[14px] leading-relaxed text-[#a3a3a3]">{f.why}</p>
        <p className="mt-3 rounded-[10px] bg-surface-2 px-3 py-2.5 text-[13px] leading-normal text-[#cfcfcf]">
          <span className="mb-0.5 block font-mono text-[10.5px] uppercase tracking-[.08em] text-dim">Evidence</span>
          {f.evidence}
        </p>
      </div>
      <div className="col-start-2 flex flex-wrap content-start gap-2 sm:col-start-auto sm:justify-end">
        <span className={`inline-flex items-center gap-1.5 whitespace-nowrap rounded-full px-2.5 py-0.5 text-xs font-semibold ${impact}`}>
          <span className="h-1.5 w-1.5 rounded-full bg-current" aria-hidden="true" />
          {f.impact.charAt(0).toUpperCase() + f.impact.slice(1)} impact
        </span>
        <span className="inline-flex rounded-full border border-white/[.14] px-2.5 py-0.5 text-xs font-medium text-[#c8c8c8]">
          <span className="sr-only">Effort: </span>
          {EFFORT_WORDS[f.effort] ?? `Effort ${f.effort}/5`}
        </span>
        <span className="inline-flex rounded-full border border-white/[.14] px-2.5 py-0.5 text-xs font-medium text-[#c8c8c8]">{cat}</span>
      </div>
    </li>
  );
}

function ResultPill({ r }: { r: 'pass' | 'fail' | 'unsure' }) {
  const cls = { pass: 'bg-pass/[.12] text-pass', fail: 'bg-fail/[.12] text-fail', unsure: 'border border-dashed border-[#6a6a6a] text-[#c8c8c8]' }[r];
  return (
    <span className={`inline-flex flex-none items-center gap-1.5 whitespace-nowrap rounded-full px-2.5 py-0.5 text-xs font-semibold ${cls}`}>
      <span className="h-1.5 w-1.5 rounded-full bg-current" aria-hidden="true" />
      {r.charAt(0).toUpperCase() + r.slice(1)}
    </span>
  );
}

function DetailCard({ i, title, value, tone, children }: { i: number; title: string; value: string; tone: 'pass' | 'warn' | 'fail'; children: ReactNode }) {
  const [ref, shown] = useReveal<HTMLDivElement>();
  return (
    <div ref={ref} data-shown={shown} className="reveal card px-[22px] py-5" style={{ '--i': i } as CSSProperties}>
      <h3 className="flex justify-between text-[15px] font-medium">
        {title}
        <b className="font-mono font-medium" style={{ color: TONE_HEX[tone] }}>
          {value}
        </b>
      </h3>
      <ul className="mt-3">{children}</ul>
    </div>
  );
}

function AuditCard({ i, title, summary, issuesOnly = false }: { i: number; title: string; summary: PageSpeedSummary | undefined; issuesOnly?: boolean }) {
  if (!summary) return null;
  const items = [...summary.audits].sort((a, b) => (a.score ?? 1) - (b.score ?? 1)).filter((a) => !issuesOnly || (a.score ?? 1) < 0.9).slice(0, 6);
  return (
    <DetailCard i={i} title={title} value={String(summary.score)} tone={scoreTone(summary.score)}>
      {items.length === 0 && <li className="border-t border-white/[.06] py-2.5 text-[13.5px] text-muted">No issues found.</li>}
      {items.map((a) => (
        <li key={a.id} className="flex items-baseline gap-2.5 border-t border-white/[.06] py-2.5 text-[13px] text-[#c8c8c8]">
          {issuesOnly ? (
            <>
              <span className="mt-1.5 h-1.5 w-1.5 flex-none self-start rounded-full bg-warn" aria-hidden="true" />
              {a.title.replace(/`/g, '')}
            </>
          ) : (
            <>
              <span className="flex-1">{a.title}</span>
              {a.displayValue && (
                <span className="text-right font-mono text-xs" style={{ color: TONE_HEX[scoreTone(Math.round((a.score ?? 0) * 100))] }}>
                  {a.displayValue}
                </span>
              )}
            </>
          )}
        </li>
      ))}
    </DetailCard>
  );
}

/** A block that slides up the first time it scrolls into view. */
function Reveal({
  as = 'div',
  className = '',
  children,
  ...rest
}: { as?: 'div' | 'section'; className?: string; children: ReactNode; id?: string; 'aria-labelledby'?: string }) {
  const [ref, shown] = useReveal<HTMLDivElement>();
  const Tag = as;
  return (
    <Tag ref={ref} data-shown={shown} className={`reveal ${className}`} {...rest}>
      {children}
    </Tag>
  );
}
