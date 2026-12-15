import { CheckId, CONFIDENCE_THRESHOLD, checkById, type CheckResultRow, type PageSpeedSummary, type ScoreCategory, type SeoCheck } from '@second-look/shared';

export const EFFORT_WORDS: Record<number, string> = { 1: 'Minutes', 2: 'An hour or two', 3: 'Half a day', 4: 'A few days', 5: 'A project' };

export type ShownResult = 'pass' | 'fail' | 'unsure' | 'not_applicable';

/** What a check shows as: fail / pass, unsure when the answer is below the confidence threshold,
 *  or not applicable when the page has nothing for the check to judge. */
export function shownResult(c: Pick<CheckResultRow, 'result' | 'confidence'>): ShownResult {
  return (c.result === 'pass' || c.result === 'fail') && c.confidence < CONFIDENCE_THRESHOLD ? 'unsure' : c.result;
}

export const RESULT_LABEL: Record<ShownResult, string> = { pass: 'Pass', fail: 'Fail', unsure: 'Unsure', not_applicable: "Doesn't apply" };
/** For tight spaces (the landing sample's narrow pill). */
export const RESULT_SHORT: Record<ShownResult, string> = { ...RESULT_LABEL, not_applicable: 'N/A' };

/** No confidence to show: the check had nothing to judge (older audits stored that as unsure at 0%). */
export function noConfidence(c: Pick<CheckResultRow, 'result' | 'confidence'>): boolean {
  return c.result === 'not_applicable' || (c.result === 'unsure' && c.confidence === 0);
}

const ORDER = CheckId.options;
export const byCheckOrder = (a: CheckResultRow, b: CheckResultRow) => ORDER.indexOf(a.check_id as CheckId) - ORDER.indexOf(b.check_id as CheckId);

export function checkName(id: string): string {
  const p = CheckId.safeParse(id);
  return p.success ? checkById(p.data).name : id;
}
export function checkProblem(id: string): string {
  const p = CheckId.safeParse(id);
  return p.success ? checkById(p.data).problem : id;
}

const FIRST_SCREEN = new Set(['tap_to_call_first_screen', 'booking_first_screen', 'single_primary_cta']);
const IN_CODE = new Set(['local_business_schema']);

/** Why a failed check has no marker on the screenshot. */
export function unmarkedReason(checkId: string): string {
  if (FIRST_SCREEN.has(checkId)) return 'Not on the first screen, so there is nothing to mark';
  if (IN_CODE.has(checkId)) return 'In the page code, not on screen';
  return 'Not found on the first screen';
}

const SEO_SHORT: Record<string, string> = {
  title: 'page title',
  meta_description: 'meta description',
  single_h1: 'a single main heading',
  lang: 'language tag',
  local_business_jsonld: 'business data',
  phone_in_text: 'phone number as text',
  address_in_text: 'street address',
};

interface Cats {
  seo?: { score: number; checks: SeoCheck[] };
  performance?: PageSpeedSummary;
  accessibility?: PageSpeedSummary;
}

/** One plain line under each category score, built from measured data only. */
export function categoryNote(cat: ScoreCategory, checks: CheckResultRow[], cats: Cats): string {
  if (cat === 'enquiry') {
    const shown = checks.map(shownResult);
    const fail = shown.filter((r) => r === 'fail').length;
    const unsure = shown.filter((r) => r === 'unsure').length;
    const na = shown.filter((r) => r === 'not_applicable').length;
    if (checks.length === 0) return 'Checklist not run';
    return `${fail} of ${checks.length - na} checks failed${unsure ? ` · ${unsure} unsure` : ''}${na ? ` · ${na} didn't apply` : ''}`;
  }
  if (cat === 'local_visibility') {
    const missing = (cats.seo?.checks ?? []).filter((c) => c.result === 'fail').map((c) => SEO_SHORT[c.id] ?? c.label.toLowerCase());
    if (!cats.seo) return 'Search basics not measured';
    return missing.length ? `Missing ${listWords(missing)}` : `All ${cats.seo.checks.length} search basics pass`;
  }
  if (cat === 'performance') {
    const lcp = cats.performance?.audits.find((a) => a.id === 'largest-contentful-paint');
    return lcp?.displayValue ? `Main content shows after ${lcp.displayValue}` : 'Google PageSpeed, mobile';
  }
  const issues = (cats.accessibility?.audits ?? []).filter((a) => (a.score ?? 1) < 0.9).length;
  return issues ? `${issues} issue${issues === 1 ? '' : 's'} found by Lighthouse` : 'No issues found by Lighthouse';
}

function listWords(xs: string[]): string {
  return xs.length <= 1 ? xs.join('') : `${xs.slice(0, -1).join(', ')} and ${xs[xs.length - 1]}`;
}

export interface History {
  /** 1-based position of this run among the site's runs. */
  run: number;
  runs: number;
  /** This run's score minus the first finished run's, when there was an earlier one. */
  delta: number | null;
}

/** Where this audit sits in its site's history. `runs` are all of the site's runs, any order. */
export function siteHistory(
  thisId: string,
  runs: { id: string; created_at: string; score: number | null; status: string }[],
): History | null {
  const sorted = [...runs].sort((a, b) => a.created_at.localeCompare(b.created_at));
  const idx = sorted.findIndex((r) => r.id === thisId);
  if (idx === -1) return null;
  const me = sorted[idx]!;
  const firstFinished = sorted.slice(0, idx).find((r) => r.score !== null && (r.status === 'complete' || r.status === 'partial'));
  return { run: idx + 1, runs: sorted.length, delta: firstFinished && me.score !== null ? Math.round(me.score - firstFinished.score!) : null };
}
