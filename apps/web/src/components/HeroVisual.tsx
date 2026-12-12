import { MOBILE_VIEWPORT } from '@second-look/shared';
import type { CSSProperties, ReactNode } from 'react';
import type { HeroMarker } from '../lib/home.ts';

// Fixed coordinate box so the leader lines land exactly on the markers.
const W = 600;
const H = 560;
const PHONE_X = 100;
const PHONE_Y = 24;
const BEZEL = 10;
const SCREEN_W = 228;
const SCREEN_H = (SCREEN_W * MOBILE_VIEWPORT.height) / MOBILE_VIEWPORT.width;
const SX = PHONE_X + BEZEL;
const SY = PHONE_Y + BEZEL;
const ELBOW_X = PHONE_X + SCREEN_W + 2 * BEZEL + 8;
const LABEL_X = 372;
/** Label slots: above and below the score card. */
const SLOTS = [38, 430];
const LINE_OFFSET = 26;

const COLOR = { pass: '#8FE0A6', fail: '#FF9B80' } as const;

function px(m: HeroMarker) {
  return {
    left: (m.box.x / 100) * SCREEN_W,
    top: (m.box.y / 100) * SCREEN_H,
    width: (m.box.w / 100) * SCREEN_W,
    height: (m.box.h / 100) * SCREEN_H,
  };
}

/** One marker per slot; with a single marker, the slot nearest to it. */
function assignSlots(markers: HeroMarker[]): number[] {
  if (markers.length !== 1) return markers.map((_, i) => SLOTS[i]!);
  const cy = SY + px(markers[0]!).top;
  return [Math.abs(cy - SLOTS[0]!) <= Math.abs(cy - SLOTS[1]!) ? SLOTS[0]! : SLOTS[1]!];
}

/**
 * The audited site's first mobile screen, dimmed, with the checked elements lit up and labelled.
 * `card` sits beside the phone (the last audit's score, or the example label).
 */
export function HeroVisual({ shot, site, markers, card }: { shot: string; site: string; markers: HeroMarker[]; card: ReactNode }) {
  const slots = assignSlots(markers);
  const description =
    `First mobile screen of ${site}` +
    (markers.length ? `. ${markers.map((m) => `${m.result === 'pass' ? 'Passed' : 'Failed'}: ${m.label}`).join('. ')}.` : '.');
  return (
    <div className="relative" style={{ width: W, height: H }}>
      <svg className="absolute left-0 top-0 overflow-visible" width={W} height={H} aria-hidden="true" fill="none">
        <defs>
          <linearGradient id="hero-ring" x1="0" y1="0" x2="1" y2="1">
            <stop offset="0" stopColor="#fff" stopOpacity=".7" />
            <stop offset=".5" stopColor="#9aa7c2" stopOpacity=".12" />
            <stop offset="1" stopColor="#fff" stopOpacity=".45" />
          </linearGradient>
          <filter id="hero-glow">
            <feGaussianBlur stdDeviation="3" />
          </filter>
        </defs>
        {[184, 284].map((cx) => (
          <g key={cx}>
            <circle cx={cx} cy={280} r={250} stroke="url(#hero-ring)" strokeWidth={1.3} />
            <circle cx={cx} cy={280} r={250} stroke="url(#hero-ring)" strokeWidth={8} opacity={0.3} filter="url(#hero-glow)" />
          </g>
        ))}
      </svg>

      <figure
        role="img"
        aria-label={description}
        className="fade-up absolute m-0 rounded-[42px] p-[10px] shadow-[0_0_0_1px_rgba(255,255,255,.16),0_50px_120px_rgba(0,0,0,.85),0_0_90px_rgba(170,190,235,.16)]"
        style={{ left: PHONE_X, top: PHONE_Y, background: 'linear-gradient(145deg,#4b4b4f,#121214 40%,#2c2c30 70%,#0a0a0b)' }}
      >
        <div className="relative overflow-hidden rounded-[33px] bg-[#111]" style={{ width: SCREEN_W, height: SCREEN_H }}>
          <img src={shot} alt="" width={SCREEN_W} className="block brightness-[.3] saturate-[.5]" />
          {markers.map((m, i) => {
            const b = px(m);
            return (
              <div key={m.label} className="fade-in absolute overflow-hidden rounded-[7px]" style={{ ...b, '--d': `${500 + i * 450}ms` } as CSSProperties}>
                <img src={shot} alt="" className="absolute max-w-none" style={{ width: SCREEN_W, left: -b.left, top: -b.top }} />
                <div
                  className="absolute inset-0 rounded-[7px] border-2"
                  style={{ borderColor: COLOR[m.result], boxShadow: `0 0 0 4px ${COLOR[m.result]}33` }}
                />
              </div>
            );
          })}
        </div>
      </figure>

      <svg className="pointer-events-none absolute left-0 top-0" width={W} height={H} aria-hidden="true" fill="none">
        {markers.map((m, i) => {
          const b = px(m);
          const d = `${750 + i * 450}ms`;
          const x0 = SX + b.left + b.width;
          const y0 = SY + b.top + b.height / 2;
          const y1 = slots[i]! + LINE_OFFSET;
          return (
            <g key={m.label} className="fade-in" style={{ '--d': d } as CSSProperties}>
              <path d={`M${x0} ${y0} H${ELBOW_X} V${y1} H${LABEL_X}`} stroke={COLOR[m.result]} strokeWidth={1.2} strokeDasharray="3 3" />
              <circle cx={x0} cy={y0} r={2.5} fill={COLOR[m.result]} />
            </g>
          );
        })}
      </svg>

      {markers.map((m, i) => (
        <div
          key={m.label}
          aria-hidden="true"
          className="fade-up absolute flex max-w-[228px] items-start gap-2.5 rounded-xl border border-white/[.14] bg-[#0e0e10]/95 px-3.5 py-2.5 text-[13px] leading-snug shadow-[0_12px_30px_rgba(0,0,0,.5)]"
          style={{ left: LABEL_X, top: slots[i], '--d': `${900 + i * 450}ms` } as CSSProperties}
        >
          <span className="mt-[18px] h-2 w-2 flex-none rounded-full" style={{ background: COLOR[m.result] }} />
          <span>
            <span className="block font-mono text-[11px] uppercase tracking-[.06em] text-muted">{m.result === 'pass' ? 'Passed' : 'Failed'}</span>
            {m.label}
          </span>
        </div>
      ))}

      <div className="fade-up absolute w-[218px]" style={{ left: LABEL_X, top: 118, '--d': '300ms' } as CSSProperties}>
        {card}
      </div>
    </div>
  );
}

const MINI_W = 112;
const MINI_H = (MINI_W * MOBILE_VIEWPORT.height) / MOBILE_VIEWPORT.width;

/** Phone-sized version: a small screenshot with the same lit-up elements, and their labels listed beside it. */
export function MiniEvidence({ shot, site, markers }: { shot: string; site: string; markers: HeroMarker[] }) {
  return (
    <div className="flex gap-4">
      <figure
        role="img"
        aria-label={`First mobile screen of ${site}${markers.length ? `. ${markers.map((m) => `${m.result === 'pass' ? 'Passed' : 'Failed'}: ${m.label}`).join('. ')}.` : '.'}`}
        className="relative m-0 flex-none overflow-hidden rounded-[18px] border-[4px] border-[#2a2a2e] bg-[#111]"
        style={{ width: MINI_W + 8, height: MINI_H + 8 }}
      >
        <img src={shot} alt="" width={MINI_W} className="block brightness-[.3] saturate-[.5]" />
        {markers.map((m, i) => {
          const b = { left: (m.box.x / 100) * MINI_W, top: (m.box.y / 100) * MINI_H, width: (m.box.w / 100) * MINI_W, height: (m.box.h / 100) * MINI_H };
          return (
            <div key={m.label} className="fade-in absolute overflow-hidden rounded-[3px]" style={{ ...b, '--d': `${400 + i * 400}ms` } as CSSProperties}>
              <img src={shot} alt="" className="absolute max-w-none" style={{ width: MINI_W, left: -b.left, top: -b.top }} />
              <div className="absolute inset-0 rounded-[3px] border-[1.5px]" style={{ borderColor: COLOR[m.result] }} />
            </div>
          );
        })}
      </figure>
      <ul className="flex min-w-0 flex-col justify-center gap-3" aria-hidden="true">
        {markers.map((m, i) => (
          <li key={m.label} style={{ '--d': `${600 + i * 400}ms` } as CSSProperties} className="fade-up flex items-start gap-2.5 text-[13.5px] leading-snug">
            <span className="mt-[18px] h-2 w-2 flex-none rounded-full" style={{ background: COLOR[m.result] }} />
            <span>
              <span className="block font-mono text-[11px] uppercase tracking-[.06em] text-muted">{m.result === 'pass' ? 'Passed' : 'Failed'}</span>
              {m.label}
            </span>
          </li>
        ))}
      </ul>
    </div>
  );
}
