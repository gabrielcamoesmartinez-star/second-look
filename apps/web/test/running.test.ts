import type { AuditStepRow } from '@second-look/shared';
import { describe, expect, it } from 'vitest';
import { elapsed, friendlyDetail, progress, stepDuration, stepResult } from '../src/lib/running.ts';

const step = (s: Partial<AuditStepRow> & Pick<AuditStepRow, 'step' | 'status'>): AuditStepRow => ({
  audit_id: '00000000-0000-4000-8000-000000000001',
  attempt: 1,
  started_at: null,
  finished_at: null,
  error_code: null,
  detail: null,
  ...s,
});

// Real details from the 12 Dec canalizadordelisboa.pt run.
describe('stepResult', () => {
  it('reads scores and counts from the worker detail', () => {
    expect(stepResult(step({ step: 'performance', status: 'done', detail: 'Score 75' }))).toEqual({ kind: 'score', value: 75, of: 100, note: 'Mobile · Lighthouse' });
    expect(stepResult(step({ step: 'seo', status: 'done', detail: '7 of 7 checks passed' }))).toMatchObject({ kind: 'score', value: 7, of: 7 });
    expect(stepResult(step({ step: 'checklist_ai', status: 'done', detail: '8 checks · 7 decided · 1 unsure' }))).toEqual({ kind: 'text', text: '7/8', note: 'decided · 1 unsure' });
  });
  it('is pending while running, and says so when skipped or failed', () => {
    expect(stepResult(step({ step: 'seo', status: 'running' }))).toEqual({ kind: 'pending' });
    expect(stepResult(undefined)).toEqual({ kind: 'pending' });
    expect(stepResult(step({ step: 'performance', status: 'failed' }))).toEqual({ kind: 'none', note: "Couldn't measure" });
    expect(stepResult(step({ step: 'summary', status: 'skipped' }))).toEqual({ kind: 'none', note: 'Skipped' });
  });
});

describe('progress', () => {
  it('counts finished steps and finds the current one', () => {
    const p = progress([
      step({ step: 'fetch', status: 'done' }),
      step({ step: 'performance', status: 'done' }),
      step({ step: 'accessibility', status: 'done' }),
      step({ step: 'seo', status: 'done' }),
      step({ step: 'checklist_ai', status: 'running' }),
    ]);
    expect(p).toEqual({ finished: 4, total: 6, current: 5 });
    expect(progress([])).toEqual({ finished: 0, total: 6, current: 1 });
  });
});

describe('formatting', () => {
  it('words the fetch detail for people and leaves unknown text alone', () => {
    expect(friendlyDetail('fetch', 'HTTP 200 · 17 candidate elements · 50 KB HTML')).toBe('HTTP 200 · 17 elements found · 50 KB of HTML');
    expect(friendlyDetail('seo', '7 of 7 checks passed')).toBe('7 of 7 checks passed');
    expect(friendlyDetail('fetch', null)).toBeNull();
  });
  it('times steps and the whole run', () => {
    expect(stepDuration(step({ step: 'fetch', status: 'done', started_at: '2026-12-12T11:41:02.823Z', finished_at: '2026-12-12T11:41:09.541Z' }))).toBe('6.7 s');
    expect(stepDuration(step({ step: 'fetch', status: 'running', started_at: '2026-12-12T11:41:02.823Z' }))).toBeNull();
    expect(elapsed('2026-12-12T11:41:01Z', Date.parse('2026-12-12T11:41:31Z'))).toBe('0:30');
    expect(elapsed('2026-12-12T11:41:01Z', Date.parse('2026-12-12T11:42:06Z'))).toBe('1:05');
  });
});
