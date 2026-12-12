import type { AuditRow } from '@second-look/shared';
import { Link } from 'react-router';
import { MIN_RUNS_FOR_TREND, scoreTone, type Site } from '../lib/home.ts';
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
  if (score === null) {
    return (
      <span className={`font-mono font-medium leading-none text-[#666] ${className}`} aria-label="No score">
        —
      </span>
    );
  }
  return (
    <span className={`font-mono font-medium leading-none tracking-[-.04em] ${TONE[scoreTone(score)]} ${className}`} aria-label={`Score ${score} out of 100`}>
      {score}
      <small className="text-[14px] font-normal tracking-normal text-[#777]">/100</small>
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
          className={`w-[9px] rounded-sm ${i === last.length - 1 ? BAR[scoreTone(s)] : 'bg-white/20'}`}
          style={{ height: `${Math.max(s, 6)}%` }}
        />
      ))}
    </span>
  );
}

/** Where a run's link goes, and what it says. */
export function runLink(a: AuditRow): { to: string; label: string } {
  if (a.status === 'queued' || a.status === 'running') return { to: `/audits/${a.id}/running`, label: 'Watch progress' };
  if (a.status === 'failed') return { to: `/audits/${a.id}`, label: 'See what went wrong' };
  return { to: `/audits/${a.id}`, label: 'Open report' };
}

export function SiteCard({ site, thumb, onRerun }: { site: Site; thumb: string | null; onRerun: (url: string) => void }) {
  const a = site.latest;
  const runs = `${site.runs.length} run${site.runs.length === 1 ? '' : 's'}`;
  const link = runLink(a);
  return (
    <article className="card grid grid-cols-[92px_1fr] sm:block" aria-label={site.key}>
      <div className="relative overflow-hidden border-r border-white/[.07] bg-[#111] sm:h-[120px] sm:border-b sm:border-r-0" aria-hidden="true">
        {thumb && <img src={thumb} alt="" loading="lazy" className="absolute left-0 top-0 w-full brightness-[.36] contrast-[1.1] grayscale" />}
      </div>
      <div className="px-4 py-3.5 sm:px-5 sm:pb-5 sm:pt-[18px]">
        <h3 className="truncate font-mono text-[13px] font-normal sm:text-sm">{site.key}</h3>
        <div className="mt-1.5 flex min-h-0 items-end justify-between sm:mt-3.5 sm:min-h-[44px]">
          <Score score={a.status === 'complete' || a.status === 'partial' ? a.score : null} className="text-[30px] sm:text-[42px]" />
          {site.scores.length >= MIN_RUNS_FOR_TREND ? <Trend scores={site.scores} /> : <span className="text-[13px] text-muted">{runs}</span>}
        </div>
        <div className="mt-2.5 flex items-center justify-between border-t border-white/[.07] pt-2.5 text-[13px] text-muted sm:mt-3.5 sm:pt-3.5">
          <StatusBadge status={a.status} />
          <span>{site.scores.length >= MIN_RUNS_FOR_TREND ? `${runs} · ` : ''}{fmtWhen(a.created_at)}</span>
        </div>
        {a.status === 'cancelled' ? (
          <button type="button" onClick={() => onRerun(a.input_url)} className="mt-2 text-[13.5px] font-medium text-link sm:mt-3 sm:text-sm">
            Run it again →
          </button>
        ) : (
          <Link to={link.to} className="mt-2 inline-block text-[13.5px] font-medium sm:mt-3 sm:text-sm">
            {link.label} →
          </Link>
        )}
      </div>
    </article>
  );
}
