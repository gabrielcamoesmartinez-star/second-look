import type { CSSProperties } from 'react';
import { scoreTone } from '../lib/home.ts';
import { useCountUp, useReveal } from '../lib/motion.ts';
import type { History } from '../lib/report.ts';

const TONE_HEX = { pass: '#8FE0A6', warn: '#F5C065', fail: '#FF9B80' } as const;

/** The overall score gauge: 44 ticks that light up to the score, with a count-up. */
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
