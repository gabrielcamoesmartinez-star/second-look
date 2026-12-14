/**
 * The landing page's TypingBox: types a URL, then steps through what an audit does.
 * Pure timing so it can be tested; the component just asks for the frame at time t.
 */
export interface TypingScript {
  url: string;
  lines: readonly string[];
}

export interface TypingFrame {
  url: string;
  line: string;
  /** Index of the line being shown, or -1 while the URL is still being typed. */
  lineIndex: number;
  caret: boolean;
}

export const CHAR_MS = 55;
export const LINE_MS = 1700;
const PAUSE_MS = 500;

/** Length of one full loop, in ms. */
export function loopMs(s: TypingScript): number {
  return s.url.length * CHAR_MS + PAUSE_MS + s.lines.length * LINE_MS;
}

/**
 * The frame at time t (ms). With reduced motion there is no typing and no blinking caret:
 * the full URL and the first line are shown, still.
 */
export function typingFrame(s: TypingScript, t: number, reduced: boolean): TypingFrame {
  if (reduced) return { url: s.url, line: s.lines[0] ?? '', lineIndex: 0, caret: false };
  const tt = ((t % loopMs(s)) + loopMs(s)) % loopMs(s);
  const typed = Math.floor(tt / CHAR_MS);
  if (typed < s.url.length) return { url: s.url.slice(0, typed), line: '', lineIndex: -1, caret: true };
  const after = tt - s.url.length * CHAR_MS - PAUSE_MS;
  if (after < 0) return { url: s.url, line: '', lineIndex: -1, caret: true };
  const i = Math.min(Math.floor(after / LINE_MS), s.lines.length - 1);
  return { url: s.url, line: s.lines[i]!, lineIndex: i, caret: true };
}
