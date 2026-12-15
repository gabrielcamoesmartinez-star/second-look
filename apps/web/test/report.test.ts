import type { CheckResultRow } from '@second-look/shared';
import { describe, expect, it } from 'vitest';
import { categoryNote, shownResult, siteHistory, unmarkedReason } from '../src/lib/report.ts';

const chk = (check_id: string, result: 'pass' | 'fail' | 'unsure', confidence: number): CheckResultRow => ({
  id: `00000000-0000-4000-8000-${String(Math.random()).slice(2, 14).padEnd(12, '0')}`,
  audit_id: '00000000-0000-4000-8000-000000000001',
  check_id,
  result,
  confidence,
  evidence: '',
  evidence_selector: null,
  box: null,
  source: 'rule',
});

// Real results from the 10 Dec santamadalena.pt audit.
const checks = [
  chk('tap_to_call_first_screen', 'fail', 1),
  chk('booking_first_screen', 'fail', 0.85),
  chk('single_primary_cta', 'fail', 0.7),
  chk('location_stated', 'pass', 0.85),
  chk('reviews_visible', 'unsure', 0.5),
  chk('hours_visible', 'pass', 0.95),
  chk('short_contact_form', 'unsure', 0),
  chk('local_business_schema', 'fail', 1),
];
const cats = {
  seo: {
    score: 71,
    checks: [
      { id: 'title', label: 'Page title', detail: '', result: 'pass' as const },
      { id: 'local_business_jsonld', label: 'LocalBusiness structured data', detail: '', result: 'fail' as const },
      { id: 'address_in_text', label: 'Address in page text', detail: '', result: 'fail' as const },
    ],
  },
  performance: { score: 60, audits: [{ id: 'largest-contentful-paint', title: 'Largest Contentful Paint', score: 0, displayValue: '28.0 s' }] },
  accessibility: {
    score: 74,
    audits: [
      { id: 'image-alt', title: 'Image elements do not have [alt] attributes', score: 0, displayValue: null },
      { id: 'color-contrast', title: 'Contrast', score: 0, displayValue: null },
    ],
  },
};

describe('categoryNote', () => {
  it('words each category from measured data', () => {
    expect(categoryNote('enquiry', checks, cats)).toBe('4 of 8 checks failed · 2 unsure');
    expect(categoryNote('local_visibility', checks, cats)).toBe('Missing business data and street address');
    expect(categoryNote('performance', checks, cats)).toBe('Main content shows after 28.0 s');
    expect(categoryNote('accessibility', checks, cats)).toBe('2 issues found by Lighthouse');
  });
});

describe('not applicable', () => {
  it('is shown as its own result, not unsure, and leaves the count', () => {
    expect(shownResult({ result: 'not_applicable', confidence: 1 })).toBe('not_applicable');
    const row = (check_id: string, result: 'pass' | 'fail' | 'not_applicable') => ({ id: check_id, audit_id: check_id, check_id, result, confidence: 1, evidence: '', evidence_selector: null, box: null, source: 'rule' as const });
    const checks = [row('tap_to_call_first_screen', 'fail'), row('local_business_schema', 'pass'), row('short_contact_form', 'not_applicable')];
    expect(categoryNote('enquiry', checks, {})).toBe("1 of 2 checks failed · 1 didn't apply");
  });
});

describe('shownResult', () => {
  it('turns a low-confidence answer into unsure', () => {
    expect(shownResult({ result: 'fail', confidence: 0.69 })).toBe('unsure');
    expect(shownResult({ result: 'fail', confidence: 0.7 })).toBe('fail');
  });
});

describe('unmarkedReason', () => {
  it('explains why a failure has no marker', () => {
    expect(unmarkedReason('tap_to_call_first_screen')).toMatch(/Not on the first screen/);
    expect(unmarkedReason('local_business_schema')).toBe('In the page code, not on screen');
  });
});

describe('siteHistory', () => {
  it('finds the run number and the change since the first finished run', () => {
    const runs = [
      { id: 'c', created_at: '2026-12-10T12:38:00Z', score: 40, status: 'complete' },
      { id: 'a', created_at: '2026-11-27T18:30:00Z', score: 69, status: 'partial' },
      { id: 'x', created_at: '2026-11-27T18:00:00Z', score: null, status: 'failed' },
      { id: 'b', created_at: '2026-11-30T22:00:00Z', score: 41, status: 'complete' },
    ];
    expect(siteHistory('c', runs)).toEqual({ run: 4, runs: 4, delta: -29 });
    expect(siteHistory('a', runs)).toEqual({ run: 2, runs: 4, delta: null });
    expect(siteHistory('zzz', runs)).toBeNull();
  });
});
