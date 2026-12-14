import { describe, expect, it } from 'vitest';
import { CHAR_MS, LINE_MS, loopMs, typingFrame } from '../src/lib/typing.ts';

const s = { url: 'https://a.pt', lines: ['one', 'two', 'three'] };

describe('TypingBox', () => {
  it('types the URL a character at a time', () => {
    expect(typingFrame(s, 0, false).url).toBe('');
    expect(typingFrame(s, CHAR_MS * 5, false).url).toBe('https');
    expect(typingFrame(s, CHAR_MS * 5, false).lineIndex).toBe(-1);
  });
  it('then steps through the lines and loops', () => {
    const start = s.url.length * CHAR_MS + 500;
    expect(typingFrame(s, start, false).line).toBe('one');
    expect(typingFrame(s, start + LINE_MS, false).line).toBe('two');
    expect(typingFrame(s, start + LINE_MS * 2 + 10, false).line).toBe('three');
    expect(typingFrame(s, loopMs(s), false).url).toBe('');
  });
  it('with reduced motion shows everything at once, still, at any time', () => {
    for (const t of [0, 123, 9999, loopMs(s) * 3]) {
      expect(typingFrame(s, t, true)).toEqual({ url: s.url, line: 'one', lineIndex: 0, caret: false });
    }
  });
});
