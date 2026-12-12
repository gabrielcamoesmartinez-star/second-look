import type { AuditRow, CheckResultRow } from '@second-look/shared';
import { describe, expect, it } from 'vitest';
import { groupBySite, heroAudit, pickHeroMarkers, scoreTone, siteLabel } from '../src/lib/home.ts';

let n = 0;
function audit(input_url: string, created_at: string, over: Partial<AuditRow> = {}): AuditRow {
  n += 1;
  return {
    id: `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`,
    user_id: '00000000-0000-4000-8000-000000000000',
    input_url,
    final_url: null,
    checklist: 'local_service',
    status: 'complete',
    error_code: null,
    error_message: null,
    score: 80,
    category_scores: null,
    summary: null,
    screenshot_path: 'u/a/mobile-first-screen.png',
    html_path: null,
    pdf_path: null,
    share_token: null,
    duration_ms: null,
    ai_input_tokens: null,
    ai_output_tokens: null,
    ai_cost_usd: null,
    created_at,
    completed_at: null,
    ...over,
  };
}

function check(check_id: string, result: 'pass' | 'fail' | 'unsure', box: CheckResultRow['box'], confidence = 1): CheckResultRow {
  return { id: '00000000-0000-4000-8000-000000000001', audit_id: '00000000-0000-4000-8000-000000000002', check_id, result, confidence, evidence: '', evidence_selector: null, box, source: 'rule' };
}

describe('scoreTone', () => {
  it('uses the Lighthouse bands', () => {
    expect(scoreTone(90)).toBe('pass');
    expect(scoreTone(89)).toBe('warn');
    expect(scoreTone(50)).toBe('warn');
    expect(scoreTone(49)).toBe('fail');
  });
});

describe('siteLabel', () => {
  it('drops scheme, www and trailing slash but keeps the path', () => {
    expect(siteLabel('https://www.Example.pt/')).toBe('example.pt');
    expect(siteLabel('https://abrirportas.pt/lisboa/')).toBe('abrirportas.pt/lisboa');
  });
});

describe('groupBySite', () => {
  it('groups runs per site, newest site first, with finished scores oldest first', () => {
    const sites = groupBySite([
      audit('https://a.pt', '2026-12-10T10:00:00Z', { score: 70 }),
      audit('https://b.pt/', '2026-12-11T10:00:00Z'),
      audit('https://www.a.pt/', '2026-12-12T10:00:00Z', { score: 90 }),
      audit('https://a.pt', '2026-12-11T09:00:00Z', { status: 'cancelled', score: null }),
    ]);
    expect(sites.map((s) => s.key)).toEqual(['a.pt', 'b.pt']);
    expect(sites[0]!.runs).toHaveLength(3);
    expect(sites[0]!.latest.score).toBe(90);
    expect(sites[0]!.scores).toEqual([70, 90]);
  });
});

describe('heroAudit', () => {
  it('picks the newest finished audit that has a screenshot', () => {
    const a = audit('https://a.pt', '2026-12-10T10:00:00Z');
    const running = audit('https://b.pt', '2026-12-12T10:00:00Z', { status: 'running', screenshot_path: null });
    const noShot = audit('https://c.pt', '2026-12-11T10:00:00Z', { screenshot_path: null });
    expect(heroAudit([a, running, noShot])?.id).toBe(a.id);
    expect(heroAudit([running])).toBeNull();
  });
});

describe('pickHeroMarkers', () => {
  const cta = { x: 9, y: 81.9, w: 82.1, h: 5.6 };
  const tel = { x: 70.8, y: 2.5, w: 10.8, h: 5 };
  it('takes the first failure and a pass on a different element, top to bottom', () => {
    const m = pickHeroMarkers([
      check('booking_first_screen', 'pass', cta),
      check('single_primary_cta', 'fail', cta, 0.75),
      check('tap_to_call_first_screen', 'pass', tel),
    ]);
    expect(m.map((x) => x.result)).toEqual(['pass', 'fail']);
    expect(m[0]!.name).toBe('Tap-to-call in the first screen');
    expect(m[1]!.box).toEqual(cta);
  });
  it('ignores unsure, low-confidence and unboxed results', () => {
    expect(pickHeroMarkers([check('single_primary_cta', 'fail', cta, 0.5), check('hours_visible', 'unsure', tel), check('reviews_visible', 'pass', null)])).toEqual([]);
  });
});
