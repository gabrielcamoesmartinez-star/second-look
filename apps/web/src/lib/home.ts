import { checkById, CheckId, CONFIDENCE_THRESHOLD, type CheckResultRow, type SiteRow } from '@second-look/shared';
import type { Box } from './markers.ts';

/** Score colour bands (same cut-offs as Lighthouse): 90+ good, 50–89 needs work, under 50 poor. */
export type Tone = 'pass' | 'warn' | 'fail';
export function scoreTone(score: number): Tone {
  if (score >= 90) return 'pass';
  if (score >= 50) return 'warn';
  return 'fail';
}

/** "https://www.example.pt/" → "example.pt"; keeps a path ("abrirportas.pt/lisboa"). Matches list_sites(). */
export function siteLabel(url: string): string {
  return url.replace(/^https?:\/\//i, '').replace(/^www\./i, '').replace(/\/+$/, '').toLowerCase();
}

/** Sites with a result first (newest run first), then sites that never finished (cancelled or failed only). */
export function orderSites(sites: SiteRow[]): SiteRow[] {
  const byLatest = (a: SiteRow, b: SiteRow) => b.latest_at.localeCompare(a.latest_at);
  return [...sites.filter((s) => s.finished_id).sort(byLatest), ...sites.filter((s) => !s.finished_id).sort(byLatest)];
}

/** The site whose newest finished audit (with a screenshot) is the most recent: what the hero shows. */
export function heroSite(sites: SiteRow[]): SiteRow | null {
  return (
    sites
      .filter((s) => s.finished_id && s.screenshot_path && s.finished_at)
      .sort((a, b) => b.finished_at!.localeCompare(a.finished_at!))[0] ?? null
  );
}

export const isActive = (s: SiteRow) => s.latest_status === 'queued' || s.latest_status === 'running';

/** Change from the first finished run to the latest. null with fewer than two scores. */
export function trendDelta(scores: number[]): { delta: number; runs: number } | null {
  if (scores.length < 2) return null;
  return { delta: Math.round(scores[scores.length - 1]! - scores[0]!), runs: scores.length };
}

/** The trend bars only mean something with a few points. */
export const MIN_RUNS_FOR_TREND = 3;

/** Time until the daily quota resets (midnight UTC), e.g. "8 h 30 min". */
export function untilReset(now = new Date()): string {
  const next = Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate() + 1);
  const mins = Math.max(1, Math.ceil((next - now.getTime()) / 60_000));
  const h = Math.floor(mins / 60);
  const m = mins % 60;
  return h ? `${h} h${m ? ` ${m} min` : ''}` : `${m} min`;
}

export interface HeroMarker {
  box: Box;
  result: 'pass' | 'fail';
  /** For a failure, the problem in fixed wording; for a pass, the check's name. */
  label: string;
}

const ORDER = CheckId.options;
const sameBox = (a: Box, b: Box) => a.x === b.x && a.y === b.y && a.w === b.w && a.h === b.h;

/**
 * Up to two marked elements for the hero: the first confident failure and the first confident pass
 * on a different element, both in checklist order. Boxes come from the page, never from the model.
 * Returned top to bottom.
 */
export function pickHeroMarkers(checks: CheckResultRow[]): HeroMarker[] {
  const usable = checks
    .filter((c) => c.box && c.confidence >= CONFIDENCE_THRESHOLD && (c.result === 'pass' || c.result === 'fail') && CheckId.safeParse(c.check_id).success)
    .sort((a, b) => ORDER.indexOf(a.check_id as CheckId) - ORDER.indexOf(b.check_id as CheckId));
  const fail = usable.find((c) => c.result === 'fail');
  const pass = usable.find((c) => c.result === 'pass' && !(fail && sameBox(c.box!, fail.box!)));
  return [fail, pass]
    .filter((c): c is CheckResultRow => c !== undefined)
    .map((c) => {
      const def = checkById(c.check_id as CheckId);
      return { box: c.box!, result: c.result as 'pass' | 'fail', label: c.result === 'fail' ? def.problem : def.name };
    })
    .sort((a, b) => a.box.y - b.box.y);
}
