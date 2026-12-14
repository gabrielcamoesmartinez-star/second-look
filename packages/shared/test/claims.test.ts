import { describe, expect, it } from 'vitest';
import { CHECKS, CheckId, CLAIMS, DEFAULT_AUDITS_PER_USER_PER_DAY, MIN_AUDITS_FOR_DURATION } from '../src/index.ts';

describe('landing page claims', () => {
  it('checksCount matches the check library', () => {
    expect(CLAIMS.checksCount).toBe(CHECKS.length);
    expect(CLAIMS.checksCount).toBe(CheckId.options.length);
  });
  it('the share image and meta tags say 8 checks (apps/web/public/og.png, apps/web/index.html)', () => {
    // If this fails, the check library changed: re-render og.png and update the og/twitter descriptions.
    expect(CLAIMS.checksCount).toBe(8);
  });
  it('the free tier line matches the quota code', () => {
    expect(CLAIMS.freeTierLine.startsWith(`${DEFAULT_AUDITS_PER_USER_PER_DAY} FREE AUDITS A DAY`)).toBe(true);
  });
  it('a median duration is only shown with enough audits behind it', () => {
    if (CLAIMS.medianDurationSeconds !== null) {
      expect(CLAIMS.medianDurationMeasured).not.toBeNull();
      expect(CLAIMS.medianDurationMeasured!.completedAudits).toBeGreaterThanOrEqual(MIN_AUDITS_FOR_DURATION);
      expect(CLAIMS.medianDurationSeconds).toBe(Math.round(CLAIMS.medianDurationMeasured!.medianMs / 1000));
    }
  });
});
