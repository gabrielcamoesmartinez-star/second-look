import { CHECKS, CLAIMS, CONFIDENCE_THRESHOLD, MOBILE_VIEWPORT, type CheckResultRow, type SharedReportResponse } from '@second-look/shared';
import { useEffect, useState, type CSSProperties, type ReactNode } from 'react';
import { Wordmark } from '../components/Logo.tsx';
import { Gauge } from '../components/Gauge.tsx';
import { getSharedReport } from '../lib/shared-report.ts';
import { hasStoredSession } from '../lib/env.ts';
import { EXAMPLE_SHARE_TOKEN } from '../lib/example.ts';
import { siteLabel } from '../lib/home.ts';
import { prefersReducedMotion, useReveal } from '../lib/motion.ts';
import { byCheckOrder, checkName, EFFORT_WORDS, noConfidence, RESULT_LABEL, RESULT_SHORT, shownResult } from '../lib/report.ts';
import { STEP_PLANS } from '../lib/running.ts';
import { typingFrame, type TypingScript } from '../lib/typing.ts';

type Sample = Extract<SharedReportResponse, { ok: true }>;

const SAMPLE_HREF = `/r/${EXAMPLE_SHARE_TOKEN}`;

/** `/`: the public landing page. Every number on it comes from CLAIMS or from the saved sample audit. */
export function Landing() {
  // The landing page is its own light entry (no Supabase client), so it only reads whether a
  // sign-in is stored. Links are plain <a>: the app loads on the page they open.
  const [session] = useState(hasStoredSession);
  const [sample, setSample] = useState<Sample | null | 'none'>(null);

  useEffect(() => {
    let live = true;
    getSharedReport(EXAMPLE_SHARE_TOKEN).then(
      (r) => live && setSample(r.ok ? r : 'none'),
      () => live && setSample('none'),
    );
    return () => {
      live = false;
    };
  }, []);

  const cta = session ? { to: '/audits', label: 'Go to your audits' } : { to: '/audits', label: 'Run a free audit' };
  const site = sample && sample !== 'none' ? siteLabel(sample.report.audit.input_url) : null;

  return (
    <div className="relative isolate overflow-x-clip">
      <a href="#main" className="sr-only focus:not-sr-only focus:absolute focus:left-4 focus:top-4 focus:z-50 focus:rounded-lg focus:bg-white focus:px-4 focus:py-2 focus:text-black">
        Skip to content
      </a>

      {/* Hero */}
      <section className="relative flex min-h-[min(900px,100svh)] flex-col" style={{ background: 'radial-gradient(120% 70% at 50% 100%, #17181B 0%, #050505 55%, #000 100%)' }}>
        <div aria-hidden="true" className="pointer-events-none absolute inset-0">
          <div className="absolute inset-y-0 left-[17%] w-px bg-white/[.06]" />
          <div className="absolute inset-y-0 left-[83%] w-px bg-white/[.06]" />
        </div>

        <header className="relative z-[2] mx-auto grid w-full max-w-[1440px] grid-cols-[1fr_auto] items-center gap-4 px-5 pb-2.5 pt-5 sm:px-10 lg:grid-cols-[1fr_auto_1fr]">
          <a href="/" aria-label="Second Look, home" className="justify-self-start rounded-md">
            <Wordmark />
          </a>
          <nav aria-label="Primary" className="hidden gap-2 lg:flex">
            <a href="#how" className="chrome-pill">How it works</a>
            <a href="#checks" className="chrome-pill">What it checks</a>
            <a href="#sample" className="chrome-pill">Sample report</a>
          </nav>
          <a href={cta.to} className="btn-solid h-10 justify-self-end px-4 text-[13.5px]">
            {session ? 'Your audits' : cta.label}
          </a>
        </header>

        <main id="main" tabIndex={-1} className="relative z-[1] flex flex-grow items-end justify-center px-5 pb-16 pt-10 outline-none sm:px-6 sm:pb-[72px]">
          <div className="flex w-full max-w-[900px] flex-col items-center text-center">
            <span className="fade-up mb-[22px] inline-flex items-center gap-2 rounded-[5px] px-[15px] py-[9px] text-[12.5px] text-[#F2F2F2]" style={{ background: 'linear-gradient(90deg,#7d7d7d 0%,#2a2a2a 52%,#0a0a0a 100%)' }}>
              <Spark />
              AI website audit · by GC Studio
            </span>
            <h1 className="rise m-0 text-[clamp(34px,5vw,64px)] font-medium leading-[1.08] tracking-[-.045em] [--d:80ms]">
              See why your website
              <br className="hidden sm:block" /> loses <em className="serif-i unblur text-[1.08em] text-muted">enquiries</em>.
            </h1>
            <p className="rise mt-5 max-w-[540px] text-[16px] text-muted [--d:80ms]">
              Paste a local business website. See what a customer sees on their phone, what stops them getting in touch, and the fixes ranked by impact, with evidence behind every answer.
            </p>

            <TypingBox site={site ?? 'canalizadordelisboa.pt'} />

            <div className="fade-up mt-[26px] flex w-full flex-col justify-center gap-2.5 [--d:320ms] min-[560px]:w-auto min-[560px]:flex-row">
              <a href={cta.to} className="btn-solid h-11 px-5 text-[14px]">
                {cta.label}
              </a>
              <a href="#sample" className="btn-ghost h-11 px-5 text-[14px]">
                See the sample report
              </a>
            </div>
            <p className="fade-up mt-3.5 font-mono text-[12px] tracking-[.04em] text-dim [--d:400ms]">{CLAIMS.freeTierLine}</p>
          </div>
        </main>

        <ul className="relative z-[1] mx-auto flex w-full max-w-[1440px] flex-wrap justify-between gap-x-6 gap-y-3 px-5 pb-9 text-[13.5px] text-[#D8D8D8] sm:px-[72px]">
          <Stat value={String(CLAIMS.checksCount)}>enquiry checks on every site</Stat>
          {CLAIMS.medianDurationSeconds !== null && <Stat value={`${CLAIMS.medianDurationSeconds}s`}>median time from URL to report</Stat>}
          <Stat value={`${MOBILE_VIEWPORT.width}px`}>checked on a phone-sized screen</Stat>
          {CLAIMS.evidencePerAnswer && <Stat value="1:1">evidence behind every answer</Stat>}
        </ul>
      </section>

      {/* Sample report */}
      <section id="sample" aria-labelledby="sample-h" className="scroll-mt-4 border-t border-white/[.08] px-5 py-20 sm:px-8 sm:py-24">
        <div className="mx-auto flex max-w-[1120px] flex-col gap-8">
          <div className="flex flex-wrap items-end justify-between gap-6">
            <div className="flex flex-col gap-2.5">
              <span className="eyebrow">Sample report · a real audit</span>
              <h2 id="sample-h" className="m-0 text-[30px] font-medium leading-[1.1] tracking-[-.04em] sm:text-[40px]">
                One score. The fixes that <em className="serif-i text-muted">matter</em>.
              </h2>
            </div>
            <a href={SAMPLE_HREF} className="btn-ghost h-10 px-4 text-[13.5px]">
              Open the full report
            </a>
          </div>
          <SampleBody sample={sample} />
        </div>
      </section>

      {/* What it checks */}
      <section id="checks" aria-labelledby="checks-h" className="scroll-mt-4 border-t border-white/[.08] py-20 sm:py-24">
        <div className="mx-auto flex max-w-[1120px] flex-col gap-2.5 px-5 sm:px-8">
          <span className="eyebrow">What it checks</span>
          <h2 id="checks-h" className="m-0 max-w-[720px] text-[30px] font-medium leading-[1.1] tracking-[-.04em] sm:text-[40px]">
            The small things that decide whether a visitor gets in touch.
          </h2>
        </div>
        <ol className="mx-auto mt-10 grid max-w-[1120px] gap-px border-y border-white/10 bg-white/[.08] sm:grid-cols-2 lg:grid-cols-4">
          {CHECKS.map((c, i) => (
            <Reveal key={c.id} as="li" i={i} className="flex gap-3 bg-black px-5 py-[22px]">
              <span className="w-8 flex-none font-mono text-[12px] text-dim">{String(i + 1).padStart(2, '0')}</span>
              <span className="flex flex-col gap-1">
                <span className="text-[15.5px]">{c.name}</span>
                <span className="text-[13.5px] text-muted">{c.reason}</span>
              </span>
            </Reveal>
          ))}
        </ol>
        <p className="mx-auto mt-5 max-w-[1120px] px-5 text-[13.5px] text-muted sm:px-8">
          Plus speed and accessibility measured by Google PageSpeed, and search basics read from the page’s code.
        </p>
      </section>

      {/* How it works */}
      <section id="how" aria-labelledby="how-h" className="scroll-mt-4 border-t border-white/[.08] px-5 py-20 sm:px-8 sm:py-24">
        <div className="mx-auto flex max-w-[1120px] flex-col gap-12">
          <div className="flex flex-col gap-2.5">
            <span className="eyebrow">How it works</span>
            <h2 id="how-h" className="m-0 text-[30px] font-medium leading-[1.1] tracking-[-.04em] sm:text-[40px]">
              Measured where it can be. Judged where it must be.
            </h2>
          </div>
          <ol className="grid gap-px border border-white/10 bg-white/10 md:grid-cols-3">
            <HowStep i={0} n="01 · Measure" title="Real tools do the measuring">
              Speed and accessibility come from Google PageSpeed. Search basics, tap-to-call links and structured data are read straight from the page’s code.
            </HowStep>
            <HowStep i={1} n="02 · Judge" title="AI judges what a visitor sees">
              It looks at a {MOBILE_VIEWPORT.width}px phone screenshot and the page text, answers each check, and says what it saw and how sure it is.
            </HowStep>
            <HowStep i={2} n="03 · Check" title="Every answer can be checked">
              Answers under {Math.round(CONFIDENCE_THRESHOLD * 100)}% confidence are marked Unsure, not guessed. Fixes come from a fixed library, never invented, and you can flag any answer you think is wrong.
            </HowStep>
          </ol>
        </div>
      </section>

      {/* Closing CTA */}
      <section aria-labelledby="cta-h" className="flex flex-col items-center gap-6 border-t border-white/[.08] px-5 pb-16 pt-24 text-center sm:pt-[120px]" style={{ background: 'radial-gradient(80% 60% at 50% 0%, #121316 0%, #000 70%)' }}>
        <h2 id="cta-h" className="m-0 text-[34px] font-medium leading-[1.1] tracking-[-.045em] sm:text-[48px]">
          Take a second look at your site.
        </h2>
        <a href={cta.to} className="btn-solid h-12 px-6 text-[15px]">
          {cta.label}
        </a>
        <p className="font-mono text-[12px] tracking-[.04em] text-dim">{CLAIMS.freeTierLine}</p>
        <footer className="mt-16 flex w-full max-w-[1120px] flex-col items-center justify-between gap-5 border-t border-white/[.08] pt-8 sm:flex-row">
          <span className="flex items-center gap-3">
            <Wordmark />
            <span className="border-l border-white/15 pl-3 font-mono text-[11px] tracking-[.06em] text-dim">BY GC STUDIO</span>
          </span>
          <nav aria-label="Legal" className="flex gap-5 text-[13.5px]">
            <a href="/privacy" className="text-muted hover:text-white">Privacy</a>
            <a href="/terms" className="text-muted hover:text-white">Terms</a>
            <a href="/bot" className="text-muted hover:text-white">Our crawler</a>
          </nav>
        </footer>
      </section>
    </div>
  );
}

/**
 * The sample report. While it loads, the same layout is drawn with placeholders (check names are
 * known in advance), so nothing below moves when the real data arrives.
 */
function SampleBody({ sample }: { sample: Sample | null | 'none' }) {
  if (sample === 'none') {
    return <p className="rounded-[20px] border border-white/10 p-8 text-muted">The sample report couldn’t be loaded right now.</p>;
  }
  const r = sample?.report ?? null;
  const site = r ? siteLabel(r.audit.input_url) : null;
  const marks = r ? markedChecks(r.checks) : new Map<string, never>();
  const top = r ? r.fixes.slice(0, 3) : null;

  return (
    <div aria-busy={!r} className="grid gap-4 rounded-[20px] border border-white/10 bg-[#070707] p-3 sm:p-4 lg:grid-cols-[1fr_340px]">
      <figure className="m-0 flex flex-col items-center gap-7 rounded-[14px] border border-white/10 bg-[#0E0E10] p-5 sm:flex-row sm:items-start sm:p-7" style={{ backgroundImage: 'radial-gradient(60% 60% at 30% 50%, rgba(255,155,128,.07), transparent 70%)' }}>
        <AnnotatedPhone shot={sample?.screenshotUrl ?? null} site={site ?? 'the sample site'} marks={marks} />
        <figcaption className="flex w-full min-w-0 flex-1 flex-col gap-3.5">
          <ChecklistList checks={r?.checks ?? null} marks={marks} />
          <p className="text-[13.5px] text-muted">Every answer comes with what the AI saw, so you can check it with your own eyes.</p>
          <p className="font-mono text-[11.5px] text-dim">{r ? `${site} · audited ${fmtDate(r.audit.created_at)}` : '\u00a0'}</p>
        </figcaption>
      </figure>

      <div className="flex min-w-0 flex-col gap-4">
        <Gauge score={r?.audit.score == null ? null : Math.round(r.audit.score)} history={null} weights={r?.audit.category_scores?.breakdown} />
        <div className="flex flex-col gap-3 rounded-[14px] border border-white/10 bg-[#0E0E10] p-5">
          <div className="flex justify-between font-mono text-[11px] tracking-[.06em]">
            <span className="text-[#D8D8D8]">{top && top.length !== 1 ? 'TOP FIXES' : 'THE FIX'}</span>
            <span className="text-dim">BY IMPACT</span>
          </div>
          {top === null ? (
            <div className="flex gap-3">
              <span className="h-4 w-5 rounded bg-white/[.06]" />
              <div className="flex flex-1 flex-col gap-1.5">
                <span className="h-[21px] w-4/5 rounded bg-white/[.06]" />
                <span className="h-[20px] w-1/2 rounded bg-white/[.06]" />
              </div>
            </div>
          ) : top.length === 0 ? (
            <p className="text-[14px] text-muted">Nothing to fix from these checks.</p>
          ) : (
            <ol className="flex flex-col gap-2.5">
              {top.map((f) => (
                <li key={f.rank} className="flex gap-3 border-b border-white/[.08] pb-2.5 last:border-0 last:pb-0">
                  <span className="font-mono text-[13px] text-dim">{String(f.rank).padStart(2, '0')}</span>
                  <div className="flex flex-col gap-1.5">
                    <span className="text-[14px]">{f.title}</span>
                    <span className={`self-start rounded px-2 py-0.5 text-[11px] font-semibold ${IMPACT_STYLE[f.impact] ?? ''}`}>
                      {cap(f.impact)} impact · {EFFORT_WORDS[f.effort] ?? `effort ${f.effort}`}
                    </span>
                  </div>
                </li>
              ))}
            </ol>
          )}
        </div>
      </div>
    </div>
  );
}

const RESULT_STYLE = {
  pass: 'bg-pass/[.12] text-pass',
  fail: 'bg-fail/[.14] text-fail',
  unsure: 'border border-dashed border-dim text-[#D8D8D8]',
  not_applicable: 'bg-white/[.06] text-muted',
} as const;
const IMPACT_STYLE: Record<string, string> = {
  high: 'bg-fail/[.14] text-fail',
  medium: 'bg-warn/[.14] text-warn',
  low: 'bg-white/[.08] text-[#D8D8D8]',
};

/** Checks marked on the screenshot: shown results with a box, numbered top to bottom. Same box twice: first one wins. */
function markedChecks(checks: CheckResultRow[]): Map<string, { n: number; result: 'pass' | 'fail'; box: NonNullable<CheckResultRow['box']> }> {
  const seen = new Set<string>();
  const rows = [...checks]
    .filter((c) => c.box && (shownResult(c) === 'pass' || shownResult(c) === 'fail'))
    .sort((a, b) => (shownResult(a) === 'fail' ? 0 : 1) - (shownResult(b) === 'fail' ? 0 : 1) || byCheckOrder(a, b))
    .filter((c) => {
      const k = JSON.stringify(c.box);
      if (seen.has(k)) return false;
      seen.add(k);
      return true;
    })
    .sort((a, b) => a.box!.y - b.box!.y);
  return new Map(rows.map((c, i) => [c.id, { n: i + 1, result: shownResult(c) as 'pass' | 'fail', box: c.box! }]));
}

function AnnotatedPhone({ shot, site, marks }: { shot: string | null; site: string; marks: ReturnType<typeof markedChecks> }) {
  const list = [...marks.entries()];
  // The screenshot is a few hundred KB, so it only loads once the section scrolls into view.
  const [ref, near] = useReveal<HTMLDivElement>();
  return (
    <div
      ref={ref}
      role="img"
      aria-label={`First mobile screen of ${site}, with ${list.length} ${list.length === 1 ? 'answer' : 'answers'} marked`}
      className="relative w-[260px] flex-none overflow-hidden rounded-[34px] border-[6px] border-[#2A2A2E] bg-[#111] shadow-[0_30px_80px_rgba(0,0,0,.6)]"
      style={{ aspectRatio: `${MOBILE_VIEWPORT.width} / ${MOBILE_VIEWPORT.height}` }}
    >
      {near && shot && <img src={shot} alt="" decoding="async" className="fade-in absolute inset-0 h-full w-full object-cover object-top" />}
      {list.map(([id, m]) => (
        <span key={id}>
          <span
            className={`absolute rounded-[6px] border-2 ${m.result === 'fail' ? 'marker-pulse border-dashed border-fail' : 'border-pass/80'}`}
            style={{ left: `${m.box.x}%`, top: `${m.box.y}%`, width: `${m.box.w}%`, height: `${m.box.h}%` }}
          />
          <span
            className="absolute grid h-[22px] w-[22px] -translate-x-1/2 -translate-y-1/2 place-items-center rounded-full bg-white text-[12px] font-bold text-black"
            style={{ left: `${Math.min(m.box.x + m.box.w, 94)}%`, top: `${m.box.y}%`, boxShadow: `0 0 0 3px rgba(0,0,0,.6), 0 0 14px ${m.result === 'fail' ? 'rgba(255,155,128,.6)' : 'rgba(143,224,166,.5)'}` }}
          >
            {m.n}
          </span>
        </span>
      ))}
    </div>
  );
}

function ChecklistList({ checks, marks }: { checks: CheckResultRow[] | null; marks: ReturnType<typeof markedChecks> }) {
  if (!checks) {
    return (
      <>
        <span className="font-mono text-[11px] tracking-[.06em] text-[#D8D8D8]">WHAT THE AI SAW · {MOBILE_VIEWPORT.width} PX SCREEN</span>
        <ul className="flex flex-col">
          {CHECKS.map((c) => (
            <li key={c.id} className="flex items-center gap-3 border-b border-white/[.06] py-2 last:border-0">
              <span className="h-[22px] w-[22px] flex-none" />
              <span className="flex-grow text-[13.5px] text-muted">{c.name}</span>
              <span className="h-[20px] w-[58px] flex-none rounded bg-white/[.06]" />
              <span className="h-[18px] w-9 flex-none rounded bg-white/[.04]" />
            </li>
          ))}
        </ul>
      </>
    );
  }
  const rows = [...checks].sort(byCheckOrder);
  return (
    <>
      <span className="font-mono text-[11px] tracking-[.06em] text-[#D8D8D8]">WHAT THE AI SAW · {MOBILE_VIEWPORT.width} PX SCREEN</span>
      <ul className="flex flex-col">
        {rows.map((c) => {
          const r = shownResult(c);
          return (
            <li key={c.id} className="flex items-center gap-3 border-b border-white/[.06] py-2 last:border-0">
              <span className="grid h-[22px] w-[22px] flex-none place-items-center">
                {marks.get(c.id) && <span className="grid h-[22px] w-[22px] place-items-center rounded-full bg-white text-[11.5px] font-bold text-black">{marks.get(c.id)!.n}</span>}
              </span>
              <span className="flex-grow text-[13.5px]">{checkName(c.check_id)}</span>
              <span className={`w-[58px] flex-none rounded px-2 py-0.5 text-center text-[11px] font-semibold ${RESULT_STYLE[r]}`} title={RESULT_LABEL[r]}>{RESULT_SHORT[r]}</span>
              <span className="w-9 flex-none text-right font-mono text-[12px] text-muted">{noConfidence(c) ? '—' : `${Math.round(c.confidence * 100)}%`}</span>
            </li>
          );
        })}
      </ul>
    </>
  );
}

function TypingBox({ site }: { site: string }) {
  const script: TypingScript = { url: `https://${site}`, lines: Object.values(STEP_PLANS).map((l) => `› ${l.toLowerCase()}…`) };
  const [t, setT] = useState(0);
  const reduced = prefersReducedMotion();
  useEffect(() => {
    if (reduced) return;
    const t0 = performance.now();
    const id = setInterval(() => setT(performance.now() - t0), 50);
    return () => clearInterval(id);
  }, [reduced]);
  const f = typingFrame(script, t, reduced);
  return (
    <div className="fade-up relative mt-[30px] w-full max-w-[560px] text-left [--d:240ms]" aria-hidden="true">
      {(['left-[-5px] top-[-5px] border-l border-t', 'right-[-5px] top-[-5px] border-r border-t', 'bottom-[-5px] left-[-5px] border-b border-l', 'bottom-[-5px] right-[-5px] border-b border-r'] as const).map((p) => (
        <span key={p} className={`absolute h-[9px] w-[9px] border-dim ${p}`} />
      ))}
      <div className="flex min-h-[94px] flex-col gap-1.5 border border-white/[.16] bg-[#0a0a0a]/70 px-4 py-3.5 font-mono text-[12px] uppercase tracking-[.05em]">
        <span className="text-dim">Auditing</span>
        <span className="truncate text-[15px] normal-case tracking-normal text-white">
          {f.url}
          {f.caret && <span className="caret ml-[3px] inline-block h-[14px] w-[7px] translate-y-[2px] bg-white" />}
        </span>
        <span className="normal-case tracking-normal text-dim">{f.line || ' '}</span>
      </div>
    </div>
  );
}

function Stat({ value, children }: { value: string; children: ReactNode }) {
  return (
    <li className="inline-flex items-center gap-3">
      <span className="rounded border border-white/20 px-1.5 py-0.5 font-mono text-[12px]">{value}</span>
      {children}
    </li>
  );
}

function HowStep({ i, n, title, children }: { i: number; n: string; title: string; children: ReactNode }) {
  return (
    <Reveal as="li" i={i} className="flex flex-col gap-2.5 bg-black p-7">
      <span className="font-mono text-[12px] uppercase text-dim">{n}</span>
      <h3 className="m-0 text-[20px] font-medium tracking-[-.02em]">{title}</h3>
      <p className="m-0 text-muted">{children}</p>
    </Reveal>
  );
}

function Reveal({ as: Tag, i, className, children }: { as: 'li' | 'div'; i: number; className: string; children: ReactNode }) {
  const [ref, shown] = useReveal<HTMLLIElement & HTMLDivElement>();
  return (
    <Tag ref={ref} data-shown={shown} className={`reveal ${className}`} style={{ '--i': i } as CSSProperties}>
      {children}
    </Tag>
  );
}

function Spark() {
  return (
    <svg width="16" height="16" viewBox="0 0 24 24" fill="#fff" aria-hidden="true" style={{ filter: 'drop-shadow(0 0 3px rgba(255,255,255,.45))' }}>
      <path d="M12 2.6c.55 0 .88.55 1.08 2.1.62 4.7 1.52 5.6 6.22 6.22 1.55.2 2.1.53 2.1 1.08s-.55.88-2.1 1.08c-4.7.62-5.6 1.52-6.22 6.22-.2 1.55-.53 2.1-1.08 2.1s-.88-.55-1.08-2.1c-.62-4.7-1.52-5.6-6.22-6.22C3.15 12.88 2.6 12.55 2.6 12s.55-.88 2.1-1.08c4.7-.62 5.6-1.52 6.22-6.22C11.12 3.15 11.45 2.6 12 2.6Z" />
    </svg>
  );
}

const cap = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);
function fmtDate(iso: string) {
  return new Date(iso).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' });
}
