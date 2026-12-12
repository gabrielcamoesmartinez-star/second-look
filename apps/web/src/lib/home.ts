import { checkById, CheckId, CONFIDENCE_THRESHOLD, type AuditRow, type CheckResultRow } from '@second-look/shared';
import type { Box } from './markers.ts';

/** Score colour bands (same cut-offs as Lighthouse): 90+ good, 50–89 needs work, under 50 poor. */
export type Tone = 'pass' | 'warn' | 'fail';
export function scoreTone(score: number): Tone {
  if (score >= 90) return 'pass';
  if (score >= 50) return 'warn';
  return 'fail';
}

/** "https://www.example.pt/" → "example.pt"; keeps a path ("abrirportas.pt/lisboa"). */
export function siteLabel(url: string): string {
  return url.replace(/^https?:\/\//i, '').replace(/^www\./i, '').replace(/\/+$/, '').toLowerCase();
}

export interface Site {
  key: string;
  /** Newest first. */
  runs: AuditRow[];
  latest: AuditRow;
  /** Scores of finished runs, oldest first (for the trend bars). */
  scores: number[];
}

/** Groups audits by site, most recently audited site first. Input order doesn't matter. */
export function groupBySite(audits: AuditRow[]): Site[] {
  const map = new Map<string, AuditRow[]>();
  for (const a of audits) {
    const k = siteLabel(a.input_url);
    map.set(k, [...(map.get(k) ?? []), a]);
  }
  const sites = [...map.entries()].map(([key, runs]) => {
    runs.sort((a, b) => b.created_at.localeCompare(a.created_at));
    const scores = runs
      .filter((r) => r.score !== null && (r.status === 'complete' || r.status === 'partial'))
      .map((r) => r.score as number)
      .reverse();
    return { key, runs, latest: runs[0]!, scores };
  });
  return sites.sort((a, b) => b.latest.created_at.localeCompare(a.latest.created_at));
}

/** The trend bars only mean something with a few points. */
export const MIN_RUNS_FOR_TREND = 3;

/** The newest finished audit that has a screenshot: what the hero shows. */
export function heroAudit(audits: AuditRow[]): AuditRow | null {
  return (
    [...audits]
      .sort((a, b) => b.created_at.localeCompare(a.created_at))
      .find((a) => (a.status === 'complete' || a.status === 'partial') && a.screenshot_path !== null) ?? null
  );
}

export interface HeroMarker {
  box: Box;
  result: 'pass' | 'fail';
  name: string;
}

const ORDER = CheckId.options;
const nameOf = (id: string) => {
  const p = CheckId.safeParse(id);
  return p.success ? checkById(p.data).name : id;
};
const sameBox = (a: Box, b: Box) => a.x === b.x && a.y === b.y && a.w === b.w && a.h === b.h;

/**
 * Up to two marked elements for the hero: the first confident failure and the first confident pass
 * on a different element, both in checklist order. Boxes come from the page, never from the model.
 * Returned top to bottom.
 */
export function pickHeroMarkers(checks: CheckResultRow[]): HeroMarker[] {
  const usable = checks
    .filter((c) => c.box && c.confidence >= CONFIDENCE_THRESHOLD && (c.result === 'pass' || c.result === 'fail'))
    .sort((a, b) => ORDER.indexOf(a.check_id as CheckId) - ORDER.indexOf(b.check_id as CheckId));
  const fail = usable.find((c) => c.result === 'fail');
  const pass = usable.find((c) => c.result === 'pass' && !(fail && sameBox(c.box!, fail.box!)));
  return [fail, pass]
    .filter((c): c is CheckResultRow => c !== undefined)
    .map((c) => ({ box: c.box!, result: c.result as 'pass' | 'fail', name: nameOf(c.check_id) }))
    .sort((a, b) => a.box.y - b.box.y);
}
