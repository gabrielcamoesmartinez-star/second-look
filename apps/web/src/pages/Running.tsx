import { errorCopy, MAX_STEP_ATTEMPTS, MOBILE_VIEWPORT, PIPELINE_STEPS, type AuditStepRow, type StepName } from '@second-look/shared';
import { useEffect, useRef, useState, type CSSProperties, type ReactNode } from 'react';
import { Link, Navigate, useParams } from 'react-router';
import { LogoMark } from '../components/Logo.tsx';
import { cancelAudit, signedArtifactUrl, TERMINAL } from '../lib/api.ts';
import { scoreTone, siteLabel } from '../lib/home.ts';
import { elapsed, friendlyDetail, progress, STEP_LABELS, STEP_PLANS, stepDuration, stepResult, type Result } from '../lib/running.ts';
import { useCountUp } from '../lib/motion.ts';
import { useLiveAudit } from '../lib/useAudit.ts';

const TONE = { pass: 'text-pass', warn: 'text-warn', fail: 'text-fail' } as const;
const SCREEN_W = 218;
const SCREEN_H = Math.round((SCREEN_W * MOBILE_VIEWPORT.height) / MOBILE_VIEWPORT.width);

export function Running() {
  const { id = '' } = useParams();
  const { audit, steps, error, loading } = useLiveAudit(id);
  const [shot, setShot] = useState<string | null>(null);
  const [now, setNow] = useState(() => Date.now());
  const [cancel, setCancel] = useState<{ asking: boolean; busy: boolean; error: string | null }>({ asking: false, busy: false, error: null });

  async function onCancel() {
    setCancel({ asking: true, busy: true, error: null });
    const res = await cancelAudit(id);
    // On success Realtime delivers status=cancelled and the page moves to the report.
    setCancel(res.ok ? { asking: true, busy: true, error: null } : { asking: true, busy: false, error: res.message });
  }

  useEffect(() => {
    if (audit?.screenshot_path && !shot) void signedArtifactUrl(audit.screenshot_path).then(setShot);
  }, [audit?.screenshot_path, shot]);

  useEffect(() => {
    const t = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(t);
  }, []);

  if (audit && TERMINAL.has(audit.status)) return <Navigate to={`/audits/${id}`} replace />;
  if (!loading && !audit) {
    return (
      <main className="mx-auto max-w-[1280px] px-5 py-10 sm:px-10">
        <p>We couldn't find that audit.</p>
        <Link to="/audits" className="mt-3 inline-block font-medium">
          Back to your audits →
        </Link>
      </main>
    );
  }

  const byStep = new Map(steps.map((s) => [s.step, s]));
  const p = progress(steps);
  const current = PIPELINE_STEPS.map((s) => byStep.get(s)).find((s) => s?.status === 'running' || s?.status === 'retrying');
  const aiReading = byStep.get('checklist_ai')?.status === 'running';
  const site = audit ? siteLabel(audit.input_url) : '…';
  const queued = audit?.status === 'queued';

  return (
    <main className="mx-auto max-w-[1280px] px-5 pb-16 sm:px-10 sm:pb-24" aria-busy="true">
      <Link to="/audits" className="mt-2 inline-flex items-center gap-2 text-[14px] font-medium">
        <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" aria-hidden="true">
          <path d="M19 12H5M11 18l-6-6 6-6" />
        </svg>
        All audits
      </Link>

      <div className="mt-5 flex flex-wrap items-end justify-between gap-6">
        <div className="min-w-0">
          <span className="inline-flex items-center gap-2.5 rounded-full bg-link/[.12] px-3.5 py-[5px] text-[13px] font-semibold text-link">
            <span className="relative flex h-2.5 w-2.5" aria-hidden="true">
              <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-link opacity-60" />
              <span className="relative inline-flex h-2.5 w-2.5 rounded-full bg-link" />
            </span>
            {queued ? 'Waiting to start' : `Running · step ${p.current} of ${p.total}`}
            {audit && <span className="font-mono font-medium">· {elapsed(audit.created_at, now)}</span>}
          </span>
          <h1 className="mt-3.5 break-all font-mono text-[26px] font-medium leading-tight tracking-[-.03em] sm:text-[40px]">{site}</h1>
          <p className="mt-2.5 text-[14px] text-muted">
            {audit && <>Started {new Date(audit.created_at).toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' })} · </>}
            usually 30–60 seconds{audit ? ` · ${audit.checklist.replace(/_/g, ' ')} checklist` : ''}
          </p>
        </div>
        <CancelControls state={cancel} setState={setCancel} onConfirm={() => void onCancel()} />
      </div>

      {error && (
        <p role="alert" className="mt-4 text-[14px] text-warn">
          Lost the live connection. Reconnecting…
        </p>
      )}

      <div
        className="mt-6 h-1 overflow-hidden rounded bg-white/[.08]"
        role="progressbar"
        aria-label="Audit progress"
        aria-valuemin={0}
        aria-valuemax={p.total}
        aria-valuenow={p.finished}
        aria-valuetext={`${p.finished} of ${p.total} steps done`}
      >
        <div className="h-full bg-gradient-to-r from-[#8FA6D8] to-link shadow-[0_0_12px_#C9D6FF] transition-[width] duration-500" style={{ width: `${(p.finished / p.total) * 100}%` }} />
      </div>

      <p className="sr-only" aria-live="polite">
        {current
          ? `${STEP_LABELS[current.step]}: ${current.status === 'retrying' ? `retrying, attempt ${current.attempt} of ${MAX_STEP_ATTEMPTS}` : 'running'}`
          : ''}
      </p>

      <div className="mt-7 grid items-start gap-5 lg:grid-cols-[400px_1fr] lg:gap-7">
        <Stage shot={shot} site={site} aiReading={aiReading} capturedAt={byStep.get('fetch')?.finished_at ?? null} />

        <div className="-order-1 lg:order-none">
          <section aria-labelledby="progress-h" className="card px-5 py-5 sm:px-[26px] sm:py-6">
            <h2 id="progress-h" className="flex items-baseline justify-between text-[18px] font-medium tracking-[-.03em]">
              Progress
              <span className="font-mono text-xs font-normal uppercase tracking-[.04em] text-muted">
                {p.finished} of {p.total} done
              </span>
            </h2>
            <ol className="mt-3.5">
              {PIPELINE_STEPS.map((name, i) => (
                <StepItem key={name} name={name} n={i + 1} step={byStep.get(name)} last={i === PIPELINE_STEPS.length - 1} />
              ))}
            </ol>
          </section>

          <div className="mt-4 grid grid-cols-2 gap-3.5 lg:grid-cols-4" aria-label="Results so far">
            <ResultCard i={0} label="Speed" result={stepResult(byStep.get('performance'))} />
            <ResultCard i={1} label="Accessibility" result={stepResult(byStep.get('accessibility'))} />
            <ResultCard i={2} label="Search basics" result={stepResult(byStep.get('seo'))} />
            <ResultCard i={3} label="Enquiry checklist" result={stepResult(byStep.get('checklist_ai'))} />
          </div>

          <p className="mt-4 flex items-start gap-2 text-[13.5px] text-muted">
            <svg className="mt-[3px] flex-none" width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true">
              <circle cx="12" cy="12" r="9" />
              <path d="M12 8v4M12 16h.01" />
            </svg>
            You can leave this page. The audit keeps running and shows up on your audits page when it's done.
          </p>
        </div>
      </div>
    </main>
  );
}

function CancelControls({
  state,
  setState,
  onConfirm,
}: {
  state: { asking: boolean; busy: boolean; error: string | null };
  setState: (s: { asking: boolean; busy: boolean; error: string | null }) => void;
  onConfirm: () => void;
}) {
  // Keyboard focus: into "Keep running" (the safe choice) when asking, back to "Cancel audit" after.
  const cancelButton = useRef<HTMLButtonElement>(null);
  const wasAsking = useRef(false);
  useEffect(() => {
    if (wasAsking.current && !state.asking) cancelButton.current?.focus();
    wasAsking.current = state.asking;
  }, [state.asking]);
  if (!state.asking) {
    return (
      <button ref={cancelButton} type="button" onClick={() => setState({ asking: true, busy: false, error: null })} className="btn-ghost h-11 px-5 text-[14.5px]">
        Cancel audit
      </button>
    );
  }
  return (
    <div className="flex max-w-[420px] flex-wrap items-center gap-2.5">
      <p id="cancel-note" className="w-full text-[13.5px] text-muted">
        Stop this audit? It still counts as one of today's audits.
      </p>
      <button
        type="button"
        onClick={onConfirm}
        disabled={state.busy}
        aria-busy={state.busy}
        aria-describedby="cancel-note"
        className="inline-flex h-10 items-center rounded-[12px] border border-fail/60 bg-fail/[.08] px-4 text-[14px] font-medium text-fail disabled:opacity-50"
      >
        {state.busy ? 'Cancelling…' : 'Yes, cancel'}
      </button>
      {!state.busy && (
        <button autoFocus type="button" onClick={() => setState({ asking: false, busy: false, error: null })} className="btn-ghost h-10 px-4 text-[14px]">
          Keep running
        </button>
      )}
      {state.error && (
        <p role="alert" className="w-full text-[13.5px] text-fail">
          {state.error}
        </p>
      )}
    </div>
  );
}

function Stage({ shot, site, aiReading, capturedAt }: { shot: string | null; site: string; aiReading: boolean; capturedAt: string | null }) {
  return (
    <figure className="relative m-0 flex flex-col items-center justify-center overflow-hidden rounded-3xl border border-white/[.09] bg-[#0a0a0c] bg-[radial-gradient(70%_60%_at_50%_45%,rgba(170,190,235,.14),transparent_70%)] px-4 pb-12 pt-5 lg:h-[600px] lg:pb-0 lg:pt-0">
      <svg className="pointer-events-none absolute inset-0 m-auto hidden lg:block" width="400" height="600" viewBox="0 0 400 600" fill="none" aria-hidden="true">
        <defs>
          <linearGradient id="run-ring" x1="0" y1="0" x2="1" y2="1">
            <stop offset="0" stopColor="#fff" stopOpacity=".55" />
            <stop offset=".5" stopColor="#9aa7c2" stopOpacity=".08" />
            <stop offset="1" stopColor="#fff" stopOpacity=".35" />
          </linearGradient>
        </defs>
        <circle cx="160" cy="290" r="200" stroke="url(#run-ring)" strokeWidth="1.2" />
        <circle cx="240" cy="290" r="200" stroke="url(#run-ring)" strokeWidth="1.2" />
      </svg>
      <div className="relative scale-[.69] rounded-[40px] p-[9px] shadow-[0_0_0_1px_rgba(255,255,255,.16),0_40px_100px_rgba(0,0,0,.85)] [margin:-73px_0] lg:scale-100 lg:[margin:0]" style={{ background: 'linear-gradient(145deg,#4b4b4f,#121214 40%,#2c2c30 70%,#0a0a0b)' }}>
        <div className="relative overflow-hidden rounded-[32px] bg-[#111]" style={{ width: SCREEN_W, height: SCREEN_H }}>
          {shot ? (
            <>
              <img src={shot} alt={`First screen of ${site} on a phone`} width={SCREEN_W} className="fade-in block brightness-[.62] saturate-[.8]" />
              {aiReading && (
                <>
                  <div className="scan-sweep pointer-events-none absolute inset-x-0 h-[90px]" aria-hidden="true" />
                  <span className="absolute bottom-4 left-1/2 flex -translate-x-1/2 items-center gap-2 whitespace-nowrap rounded-full border border-link/35 bg-[#0e0e10]/90 px-3 py-1.5 font-mono text-[10.5px] uppercase tracking-[.06em] text-link">
                    <span className="h-1.5 w-1.5 animate-pulse rounded-full bg-link" aria-hidden="true" />
                    AI reading this screen
                  </span>
                </>
              )}
            </>
          ) : (
            <div className="flex h-full flex-col items-center justify-center gap-3 text-center">
              <LogoMark size={28} />
              <span className="font-mono text-[11px] uppercase tracking-[.08em] text-muted">Opening the page…</span>
              <span className="absolute inset-0 animate-pulse bg-white/[.03]" aria-hidden="true" />
            </div>
          )}
        </div>
      </div>
      <figcaption className="absolute inset-x-0 bottom-4 text-center font-mono text-[11.5px] uppercase tracking-[.06em] text-muted lg:bottom-[18px]">
        {capturedAt ? `Captured ${new Date(capturedAt).toLocaleTimeString('en-GB')} · ${MOBILE_VIEWPORT.width} px wide` : 'What the phone sees'}
      </figcaption>
    </figure>
  );
}

function StepItem({ name, n, step, last }: { name: StepName; n: number; step: AuditStepRow | undefined; last: boolean }) {
  const status = step?.status ?? 'queued';
  const done = status === 'done';
  const detail = done ? friendlyDetail(name, step?.detail ?? null) : null;
  let sub: ReactNode = STEP_PLANS[name];
  let subClass = 'text-muted';
  if (done && detail) sub = detail;
  if (status === 'running') subClass = 'text-link';
  if (status === 'retrying') {
    sub = `${step?.detail ? `${step.detail.split('\n')[0]} · ` : ''}retrying, attempt ${step?.attempt ?? 1} of ${MAX_STEP_ATTEMPTS}`;
    subClass = 'text-warn';
  }
  if (status === 'failed') {
    sub = step?.error_code ? errorCopy(step.error_code).message : 'This step failed.';
    subClass = 'text-fail';
  }
  if (status === 'skipped') sub = step?.detail ?? 'Skipped';
  if (status === 'queued') sub = 'Waiting';

  const icon =
    status === 'done' ? (
      <span className="border-pass/45 bg-pass/[.14] text-pass">✓</span>
    ) : status === 'running' ? (
      <span className="border-2 border-link bg-link/[.12] text-link shadow-[0_0_16px_rgba(201,214,255,.45)]">{n}</span>
    ) : status === 'retrying' ? (
      <span className="border-warn/50 bg-warn/[.14] text-warn">!</span>
    ) : status === 'failed' ? (
      <span className="border-fail/50 bg-fail/[.14] text-fail">✕</span>
    ) : (
      <span className={`border-dashed border-[#5a5a5e] bg-surface text-[#8a8a8a] ${status === 'skipped' ? 'opacity-60' : ''}`}>{status === 'skipped' ? '–' : n}</span>
    );

  const time =
    status === 'done' || status === 'failed' ? stepDuration(step!) ?? '' : status === 'running' ? 'running' : status === 'retrying' ? 'retrying' : '—';

  return (
    <li data-step={name} data-status={status} className="relative grid grid-cols-[30px_1fr_auto] gap-3.5 py-3">
      {!last && <span className={`absolute bottom-[-12px] left-[14px] top-[42px] w-0.5 ${done ? 'bg-pass/35' : 'bg-white/[.08]'}`} aria-hidden="true" />}
      <span key={status} className={`relative z-[1] ${status === 'queued' ? '' : 'pop-in'} [&>span]:flex [&>span]:h-[30px] [&>span]:w-[30px] [&>span]:items-center [&>span]:justify-center [&>span]:rounded-full [&>span]:border [&>span]:font-mono [&>span]:text-xs`} aria-hidden="true">
        {icon}
      </span>
      <div className="min-w-0">
        <p className={`text-[15px] font-medium ${status === 'queued' ? 'text-[#bdbdbd]' : ''}`}>
          {STEP_LABELS[name]}
          {name === 'performance' && <Tag>Google PageSpeed</Tag>}
          {name === 'accessibility' && <Tag>same run</Tag>}
          <span className="sr-only">: {status}</span>
        </p>
        <p key={`${status}`} className={`fade-in mt-0.5 text-[13px] ${subClass}`}>
          {sub}
        </p>
      </div>
      <span className={`pt-[5px] text-right font-mono text-xs ${status === 'running' ? 'text-link' : status === 'retrying' ? 'text-warn' : 'text-muted'}`}>{time}</span>
    </li>
  );
}

function Tag({ children }: { children: ReactNode }) {
  return (
    <span className="ml-2 hidden rounded-full border border-white/[.12] px-[7px] py-px align-[2px] font-mono text-[10.5px] uppercase tracking-[.06em] text-muted sm:inline-block">
      {children}
    </span>
  );
}

function ResultCard({ label, result, i }: { label: string; result: Result; i: number }) {
  const n = useCountUp(result.kind === 'score' ? result.value : 0, result.kind === 'score', 700);
  return (
    <div className="rounded-2xl border border-white/[.09] bg-surface px-[18px] py-4">
      <p className="font-mono text-[11px] uppercase tracking-[.06em] text-muted">{label}</p>
      {result.kind === 'pending' && (
        <>
          <div className="mt-2 h-[34px] w-[70px] animate-pulse rounded-lg bg-[#1b1b1e]" aria-hidden="true" />
          <div className="mt-2.5 h-[11px] w-[70%] animate-pulse rounded-md bg-[#1b1b1e]" aria-hidden="true" />
          <span className="sr-only">Not done yet</span>
        </>
      )}
      {result.kind === 'score' && (
        <div className="pop-in" style={{ '--d': `${i * 60}ms` } as CSSProperties}>
          <p
            className={`mt-2 font-mono text-[34px] font-medium leading-none tracking-[-.04em] ${TONE[scoreTone((result.value / result.of) * 100)]}`}
            aria-label={`${result.value} out of ${result.of}`}
          >
            <span aria-hidden="true">{n}</span>
            <small className="text-[13px] font-normal tracking-normal text-[#8f8f8f]" aria-hidden="true">
              /{result.of}
            </small>
          </p>
          <p className="mt-2 text-[12.5px] text-muted">{result.note}</p>
        </div>
      )}
      {result.kind === 'text' && (
        <div className="pop-in">
          <p className="mt-2 font-mono text-[34px] font-medium leading-none tracking-[-.04em] text-white">{result.text}</p>
          <p className="mt-2 text-[12.5px] text-muted">{result.note}</p>
        </div>
      )}
      {result.kind === 'none' && (
        <div className="fade-in">
          <p className="mt-2 font-mono text-[34px] font-medium leading-none text-[#777]" aria-hidden="true">
            —
          </p>
          <p className="mt-2 text-[12.5px] text-muted">{result.note}</p>
        </div>
      )}
    </div>
  );
}
