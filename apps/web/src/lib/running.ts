import { PIPELINE_STEPS, type AuditStepRow, type StepName } from '@second-look/shared';

export const STEP_LABELS: Record<StepName, string> = {
  fetch: 'Open the page on a phone',
  performance: 'Measure speed',
  accessibility: 'Check accessibility',
  seo: 'Check search basics',
  checklist_ai: 'Judge the enquiry checklist',
  summary: 'Write the summary and rank fixes',
};

/** What a step does, shown while it is running or waiting. */
export const STEP_PLANS: Record<StepName, string> = {
  fetch: 'Loading the site in a phone-sized browser',
  performance: 'Google PageSpeed, mobile',
  accessibility: 'Google PageSpeed, same run as speed',
  seo: 'Title, headings, structured data, phone and address',
  checklist_ai: 'Rules and AI, using the screenshot and the page',
  summary: 'Plain-English summary and fixes ranked by impact',
};

const FINISHED = new Set(['done', 'failed', 'skipped']);

export function progress(steps: AuditStepRow[]): { finished: number; total: number; current: number } {
  const by = new Map(steps.map((s) => [s.step, s]));
  const finished = PIPELINE_STEPS.filter((n) => FINISHED.has(by.get(n)?.status ?? 'queued')).length;
  const firstOpen = PIPELINE_STEPS.findIndex((n) => !FINISHED.has(by.get(n)?.status ?? 'queued'));
  return { finished, total: PIPELINE_STEPS.length, current: firstOpen === -1 ? PIPELINE_STEPS.length : firstOpen + 1 };
}

/** Seconds a finished step took, e.g. "6.7 s". */
export function stepDuration(s: AuditStepRow): string | null {
  if (!s.started_at || !s.finished_at) return null;
  const secs = (Date.parse(s.finished_at) - Date.parse(s.started_at)) / 1000;
  return secs >= 0 ? `${secs.toFixed(1)} s` : null;
}

/** "0:30", "1:05". */
export function elapsed(fromIso: string, now = Date.now()): string {
  const s = Math.max(0, Math.floor((now - Date.parse(fromIso)) / 1000));
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
}

/** The worker's step detail, worded for people. Unknown formats pass through unchanged. */
export function friendlyDetail(step: StepName, detail: string | null): string | null {
  if (!detail) return null;
  if (step === 'fetch') {
    const m = /^HTTP (\d+) · (\d+) candidate elements · (\d+) KB HTML$/.exec(detail);
    if (m) return `HTTP ${m[1]} · ${m[2]} elements found · ${m[3]} KB of HTML`;
  }
  return detail;
}

export type Result =
  | { kind: 'score'; value: number; of: number; note: string }
  | { kind: 'text'; text: string; note: string }
  | { kind: 'pending' }
  | { kind: 'none'; note: string };

/** The "results so far" card for a step, read from its stored detail. */
export function stepResult(s: AuditStepRow | undefined): Result {
  if (!s || s.status === 'queued' || s.status === 'running' || s.status === 'retrying') return { kind: 'pending' };
  if (s.status === 'skipped') return { kind: 'none', note: 'Skipped' };
  if (s.status === 'failed') return { kind: 'none', note: "Couldn't measure" };
  const d = s.detail ?? '';
  let m = /^Score (\d+)/.exec(d);
  if (m) return { kind: 'score', value: Number(m[1]), of: 100, note: s.step === 'performance' ? 'Mobile · Lighthouse' : 'Lighthouse' };
  m = /^(\d+) of (\d+) checks passed/.exec(d);
  if (m) return { kind: 'score', value: Number(m[1]), of: Number(m[2]), note: 'checks passed' };
  m = /^(\d+) checks · (\d+) decided · (\d+) unsure/.exec(d);
  if (m) return { kind: 'text', text: `${m[2]}/${m[1]}`, note: `decided · ${m[3]} unsure` };
  return { kind: 'none', note: d || 'Done' };
}
