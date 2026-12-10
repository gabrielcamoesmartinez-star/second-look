import { describe, expect, it } from 'vitest';
import { badgeLabel, groupMarkers } from '../src/lib/markers.ts';

describe('groupMarkers', () => {
  it('draws one box for checks that cite the same element', () => {
    const b = { x: 20.2, y: 50.3, w: 59.6, h: 9 };
    const g = groupMarkers([{ id: 'a', box: b }, { id: 'b', box: { ...b } }, { id: 'c', box: { x: 1, y: 2, w: 3, h: 4 } }, { id: 'd', box: b }]);
    expect(g).toHaveLength(2);
    expect(g[0]!.numbers).toEqual([1, 2, 4]);
    expect(g[1]!.numbers).toEqual([3]);
  });
  it('labels runs compactly', () => {
    expect(badgeLabel([3])).toBe('3');
    expect(badgeLabel([1, 2])).toBe('1, 2');
    expect(badgeLabel([1, 2, 3])).toBe('1–3');
    expect(badgeLabel([1, 2, 4])).toBe('1, 2, 4');
  });
});
