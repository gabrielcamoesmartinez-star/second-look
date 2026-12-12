import type { AuditRow, SiteRow } from '@second-look/shared';
import type { CSSProperties } from 'react';
import { Link } from 'react-router';
import { MIN_RUNS_FOR_TREND, scoreTone, trendDelta } from '../lib/home.ts';
import { useCountUp, useReveal } from '../lib/motion.ts';
import { StatusBadge } from './StatusBadge.tsx';

const TONE = { pass: 'text-pass', warn: 'text-warn', fail: 'text-fail' } as const;
const BAR = { pass: 'bg-pass', warn: 'bg-warn', fail: 'bg-fail' } as const;

/** "today 11:41", "yesterday 09:02" or "10 Dec 12:45" (in the viewer's time zone). */
export function fmtWhen(iso: string, now = new Date()): string {
  const d = new Date(iso);
  const time = d.toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' });
  const day = (x: Date) => new Date(x.getFullYear(), x.getMonth(), x.getDate()).getTime();
  const diff = Math.round((day(now) - day(d)) / 86_400_000);
  if (diff === 0) return `today ${time}`;
  if (diff === 1) return `yesterday ${time}`;
  const date = d.toLocaleDateString('en-GB', { day: 'numeric', month: 'short', ...(d.getFullYear() !== now.getFullYear() ? { year: 'numeric' } : {}) });
  return `${date} ${time}`;
}

export function Score({ score, className = '' }: { score: number | null; className?: string }) {
  const [ref, shown] = useReveal<HTMLSpanElement>();
  const n = useCountUp(score ?? 0, shown && score !== null);
  if (score === null) {
    return (
      <span className={`font-mono font-medium leading-none text-[#777] ${className}`} aria-label="No score">
        —
      </span>
    );
  }
  return (
    <span ref={ref} className={`font-mono font-medium leading-none tracking-[-.04em] ${TONE[scoreTone(score)]} ${className}`} aria-label={`Score ${score} out of 100`}>
      <span aria-hidden="true">{n}</span>
      <small className="text-[14px] font-normal tracking-normal text-[#8f8f8f]" aria-hidden="true">
        /100
      </small>
    </span>
  );
}

/** "▼ 29 since first run" — the change from the first finished run to the latest. */
export function Delta({ scores, className = '' }: { scores: number[]; className?: string }) {
  const t = trendDelta(scores);
  if (!t) return null;
  const { delta, runs } = t;
  const text = delta === 0 ? 'No change' : `${delta > 0 ? '▲' : '▼'} ${Math.abs(delta)}`;
  const label = delta === 0 ? `No change over ${runs} runs` : `${delta > 0 ? 'Up' : 'Down'} ${Math.abs(delta)} points since the first of ${runs} runs`;
  return (
    <span className={`text-[13px] ${className}`} aria-label={label}>
      <span aria-hidden="true">
        <span className={`font-mono font-medium ${delta > 0 ? 'text-pass' : delta < 0 ? 'text-fail' : 'text-muted'}`}>{text}</span>
        <span className="text-muted"> since first run</span>
      </span>
    </span>
  );
}

/** Score bars, oldest to newest; only drawn once there are enough runs to mean something. */
export function Trend({ scores, className = '' }: { scores: number[]; className?: string }) {
  if (scores.length < MIN_RUNS_FOR_TREND) return null;
  const last = scores.slice(-8);
  return (
    <span className={`flex h-[30px] items-end gap-1 ${className}`} role="img" aria-label={`Last ${last.length} scores: ${last.join(', ')}`}>
      {last.map((s, i) => (
        <span
          key={i}
          className={`grow-y w-[9px] rounded-sm ${i === last.length - 1 ? BAR[scoreTone(s)] : 'bg-white/20'}`}
          style={{ height: `${Math.max(s, 6)}%`, '--i': i } as CSSProperties}
        />
      ))}
    </span>
  );
}

/** Where a run's link goes, and what it says. */
export function runLink(a: Pick<AuditRow, 'id' | 'status'>): { to: string; label: string } {
  if (a.status === 'queued' || a.status === 'running') return { to: `/audits/${a.id}/running`, label: 'Watch progress' };
  if (a.status === 'failed') return { to: `/audits/${a.id}`, label: 'See what went wrong' };
  return { to: `/audits/${a.id}`, label: 'Open report' };
}

const NO_RESULT: Record<SiteRow['latest_status'], string> = {
  queued: 'Audit in progress.',
  running: 'Audit in progress.',
  cancelled: 'Cancelled before a result.',
  failed: "Couldn't be audited.",
  complete: 'No score for this run.',
  partial: 'No score for this run.',
};

const runsText = (n: number) => `${n} run${n === 1 ? '' : 's'}`;

export function SiteCard({ site, onRerun, i = 0 }: { site: SiteRow; onRerun: (url: string) => void; i?: number }) {
  const [ref, shown] = useReveal<HTMLElement>();
  const finished = site.finished_id !== null;
  const latestDiffers = finished && site.latest_id !== site.finished_id;
  return (
    <article ref={ref} data-shown={shown} className="reveal card flex flex-col p-5 hover:border-white/20" style={{ '--i': i % 3 } as CSSProperties} aria-label={site.site}>
      <div className="flex items-start justify-between gap-3">
        <h3 className="min-w-0 truncate font-mono text-sm font-normal">{site.site}</h3>
        {(!finished || latestDiffers) && <StatusBadge status={site.latest_status} />}
      </div>

      {finished ? (
        <div className="mt-4 flex items-end justify-between gap-3">
          <div>
            <Score score={site.finished_score} className="block text-[40px]" />
            <Delta scores={site.scores} className="mt-2 block" />
          </div>
          <Trend scores={site.scores} />
        </div>
      ) : (
        <p className="mt-4 text-[14px] text-muted">{NO_RESULT[site.latest_status]}</p>
      )}

      <p className="mt-4 border-t border-white/[.07] pt-3.5 text-[13px] text-muted">
        {runsText(site.runs)} · {finished && !latestDiffers ? fmtWhen(site.finished_at!) : `last ${fmtWhen(site.latest_at)}`}
        {latestDiffers && site.latest_status !== 'queued' && site.latest_status !== 'running' && <> · result from {fmtWhen(site.finished_at!)}</>}
      </p>

      <div className="mt-2.5 flex flex-wrap gap-x-5 gap-y-1 text-[14px] font-medium">
        {(site.latest_status === 'queued' || site.latest_status === 'running') && (
          <Link to={`/audits/${site.latest_id}/running`}>Watch progress →</Link>
        )}
        {finished && <Link to={`/audits/${site.finished_id}`}>Open report →</Link>}
        {!finished && site.latest_status === 'failed' && <Link to={`/audits/${site.latest_id}`}>See what went wrong →</Link>}
        {!finished && (site.latest_status === 'complete' || site.latest_status === 'partial') && <Link to={`/audits/${site.latest_id}`}>Open report →</Link>}
        {site.latest_status === 'cancelled' && (
          <button type="button" onClick={() => onRerun(site.input_url)} className="font-medium text-link">
            Run it again →
          </button>
        )}
      </div>
    </article>
  );
}
