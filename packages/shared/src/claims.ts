/**
 * Every claim the landing page makes, in one place. The landing page reads only from here
 * (spec §9). Each value is either derived from the code it describes or measured in production.
 */
import { CHECKS } from './checks.ts';
import { DEFAULT_AUDITS_PER_USER_PER_DAY } from './config.ts';

/** Audits that must exist before a measured duration is shown. */
export const MIN_AUDITS_FOR_DURATION = 20;

export interface Claims {
  checksCount: number;
  /**
   * Median time from URL to finished report, measured from production (completed audits).
   * null hides it. Set only once at least MIN_AUDITS_FOR_DURATION audits have completed.
   */
  medianDurationSeconds: number | null;
  /** Measurement behind medianDurationSeconds, for the record. */
  medianDurationMeasured: { on: string; completedAudits: number; medianMs: number } | null;
  freeTierLine: string;
  /** Every checklist answer carries the evidence it was based on. */
  evidencePerAnswer: true;
}

export function freeTierLine(auditsPerDay: number): string {
  return `${auditsPerDay} FREE AUDITS A DAY · SIGN IN WITH EMAIL`;
}

export const CLAIMS: Claims = {
  checksCount: CHECKS.length,
  // Measured 14 Dec 2026: 15 completed audits, median 37.3 s. Under 20, so hidden.
  medianDurationSeconds: null,
  medianDurationMeasured: { on: '2026-12-14', completedAudits: 15, medianMs: 37284 },
  freeTierLine: freeTierLine(DEFAULT_AUDITS_PER_USER_PER_DAY),
  evidencePerAnswer: true,
};
