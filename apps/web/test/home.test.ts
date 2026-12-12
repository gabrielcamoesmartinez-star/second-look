import type { CheckResultRow, SiteRow } from '@second-look/shared';
import { describe, expect, it } from 'vitest';
import { heroSite, orderSites, pickHeroMarkers, scoreTone, siteLabel, trendDelta, untilReset } from '../src/lib/home.ts';

let n = 0;
const uuid = () => `00000000-0000-4000-8000-${String(++n).padStart(12, '0')}`;
function site(name: string, latest_at: string, over: Partial<SiteRow> = {}): SiteRow {
  return {
    site: name,
    runs: 1,
    latest_id: uuid(),
    latest_status: 'complete',
    latest_at,
    input_url: `https://${name}/`,
    finished_id: uuid(),
    finished_score: 80,
    finished_at: latest_at,
    screenshot_path: 'u/a/shot.png',
    scores: [80],
    ...over,
  };
}
function check(check_id: string, result: 'pass' | 'fail' | 'unsure', box: CheckResultRow['box'], confidence = 1): CheckResultRow {
  return { id: uuid(), audit_id: uuid(), check_id, result, confidence, evidence: '', evidence_selector: null, box, source: 'rule' };
}

describe('scoreTone', () => {
  it('uses the Lighthouse bands', () => {
    expect([90, 89, 50, 49].map(scoreTone)).toEqual(['pass', 'warn', 'warn', 'fail']);
  });
});

describe('siteLabel', () => {
  it('drops scheme, www and trailing slash but keeps the path', () => {
    expect(siteLabel('https://www.Example.pt/')).toBe('example.pt');
    expect(siteLabel('https://abrirportas.pt/lisboa/')).toBe('abrirportas.pt/lisboa');
  });
});

describe('orderSites', () => {
  it('puts sites with a result first, then ones that never finished, each newest first', () => {
    const cancelledOnly = site('c.pt', '2026-12-12T10:00:00Z', { finished_id: null, finished_score: null, finished_at: null, latest_status: 'cancelled', scores: [] });
    const older = site('a.pt', '2026-12-10T10:00:00Z');
    const newer = site('b.pt', '2026-12-11T10:00:00Z');
    expect(orderSites([older, cancelledOnly, newer]).map((s) => s.site)).toEqual(['b.pt', 'a.pt', 'c.pt']);
  });
});

describe('heroSite', () => {
  it('picks the site with the newest finished audit that has a screenshot', () => {
    const running = site('r.pt', '2026-12-12T12:00:00Z', { latest_status: 'running', finished_at: '2026-12-01T00:00:00Z' });
    const noShot = site('n.pt', '2026-12-11T12:00:00Z', { screenshot_path: null });
    const best = site('b.pt', '2026-12-10T12:00:00Z');
    expect(heroSite([running, noShot, best])?.site).toBe('b.pt');
    expect(heroSite([site('x.pt', '2026-12-10T00:00:00Z', { finished_id: null, finished_at: null })])).toBeNull();
  });
});

describe('trendDelta', () => {
  it('compares the latest finished score with the first', () => {
    expect(trendDelta([69, 41, 40])).toEqual({ delta: -29, runs: 3 });
    expect(trendDelta([80])).toBeNull();
  });
});

describe('untilReset', () => {
  it('counts down to midnight UTC', () => {
    expect(untilReset(new Date('2026-12-12T15:30:00Z'))).toBe('8 h 30 min');
    expect(untilReset(new Date('2026-12-12T23:59:30Z'))).toBe('1 min');
    expect(untilReset(new Date('2026-12-12T22:00:00Z'))).toBe('2 h');
  });
});

describe('pickHeroMarkers', () => {
  const cta = { x: 9, y: 81.9, w: 82.1, h: 5.6 };
  const tel = { x: 70.8, y: 2.5, w: 10.8, h: 5 };
  it('takes the first failure (worded as the problem) and a pass on another element, top to bottom', () => {
    const m = pickHeroMarkers([
      check('booking_first_screen', 'pass', cta),
      check('single_primary_cta', 'fail', cta, 0.75),
      check('tap_to_call_first_screen', 'pass', tel),
    ]);
    expect(m.map((x) => [x.result, x.label])).toEqual([
      ['pass', 'Tap-to-call in the first screen'],
      ['fail', 'No single main button stands out'],
    ]);
  });
  it('ignores unsure, low-confidence, unboxed and unknown results', () => {
    expect(
      pickHeroMarkers([
        check('single_primary_cta', 'fail', cta, 0.5),
        check('hours_visible', 'unsure', tel),
        check('reviews_visible', 'pass', null),
        check('made_up', 'fail', tel),
      ]),
    ).toEqual([]);
  });
});
