import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';

// Second Look's own audit flagged our meta description at 173 characters. Keep it in the
// 50–160 range the product itself recommends.
describe('page meta', () => {
  for (const file of ['index.html', 'app.html']) {
    it(`${file} has a meta description of 50–160 characters`, () => {
      const html = readFileSync(join(__dirname, '..', file), 'utf8');
      const m = html.match(/<meta name="description" content="([^"]*)"/);
      expect(m).not.toBeNull();
      const len = (m?.[1] ?? '').length;
      expect(len).toBeGreaterThanOrEqual(50);
      expect(len).toBeLessThanOrEqual(160);
    });
  }
});
