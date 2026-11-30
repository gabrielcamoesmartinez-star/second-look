import { describe, expect, it } from 'vitest';
import { captureNoteForAi, countSiteRefusals } from '../src/capture.ts';

describe('countSiteRefusals', () => {
  const page = 'https://www.santamadalena.pt/';
  it('counts only the site\'s own refused files, treating www and bare host as one site', () => {
    const failed = [
      { url: 'https://www.santamadalena.pt/assets/img/a.png', reason: 'HTTP 429 (text/html)' },
      { url: 'https://santamadalena.pt/assets/js/b.js', reason: 'HTTP 403 (text/html)' },
      { url: 'https://www.santamadalena.pt/c.css', reason: 'HTTP 503 (text/html)' },
      { url: 'https://www.santamadalena.pt/d.js', reason: 'browser: net::ERR_ABORTED' }, // not a refusal
      { url: 'https://www.santamadalena.pt/e.png', reason: 'HTTP 404 (text/html)' }, // missing, not refused
      { url: 'https://ad.doubleclick.net/x', reason: 'HTTP 429 (text/html)' }, // third party
      { url: 'https://evil.santamadalena.pt.example/x', reason: 'HTTP 429 (text/html)' }, // look-alike host
    ];
    expect(countSiteRefusals(failed, page)).toBe(3);
  });
  it('is 0 for no failures or a bad page URL', () => {
    expect(countSiteRefusals([], page)).toBe(0);
    expect(countSiteRefusals([{ url: page, reason: 'HTTP 429' }], 'not a url')).toBe(0);
  });
  it('only writes an AI note when something was refused', () => {
    expect(captureNoteForAi(0)).toBeNull();
    expect(captureNoteForAi(44)).toContain('refused 44');
  });
});
