/**
 * Owner summary: a second, small AI call that writes 3 short paragraphs from
 * the structured results only. The validator rejects the wrong shape and any
 * number that doesn't appear in the input.
 */
import { z } from 'zod';
import { checkById, type CheckResult } from './checks.ts';
import type { RankedFix } from './fixes.ts';
import type { ScoreOutput } from './scoring.ts';
import { CATEGORY_LABELS } from './scoring.ts';

/** What the prompt asks for. */
export const SUMMARY_TARGET_PARAGRAPH_CHARS = 400;
/** What the validator accepts (some margin over the target). */
export const SUMMARY_MAX_PARAGRAPH_CHARS = 600;
export const SUMMARY_MAX_WORDS = 280;

export interface SummaryInput {
  url: string;
  score: ScoreOutput;
  checks: CheckResult[];
  fixes: RankedFix[];
}

export function summaryFacts(input: SummaryInput): Record<string, unknown> {
  return {
    website: input.url,
    overall_score_out_of_100: input.score.score,
    categories: Object.fromEntries(
      Object.entries(input.score.categories).map(([k, v]) => [CATEGORY_LABELS[k as keyof typeof CATEGORY_LABELS], v.score === null ? 'not measured' : v.score]),
    ),
    checks: input.checks.map((c) => ({ check: checkById(c.check_id).name, result: c.result, evidence: c.evidence })),
    top_fixes: input.fixes.slice(0, 3).map((f) => ({ fix: f.title, impact: f.impact })),
  };
}

export const SUMMARY_SYSTEM_PROMPT = `You write a short summary of a website audit for the owner of a small local business. They are not technical.
Write exactly 3 short paragraphs. Each paragraph: at most 3 sentences and under ${SUMMARY_TARGET_PARAGRAPH_CHARS} characters.
1. How the site does overall at turning visitors into enquiries, in plain words.
2. The most important problems found.
3. What to do first, using the top fixes.
Reply with only a JSON object: {"paragraphs": ["first paragraph", "second paragraph", "third paragraph"]}
Use ONLY the facts provided. Do not add facts, numbers, percentages, prices or claims that are not in them. You may mention the overall score as given.
No headings, no bullet points, no greetings, no sign-off, no markdown inside the paragraphs.`;

export function buildSummaryUserText(input: SummaryInput): string {
  return `FACTS:\n${JSON.stringify(summaryFacts(input), null, 2)}`;
}

/** Every number in the text must appear somewhere in the facts. */
function numbersIn(s: string): string[] {
  return s.match(/\d+(?:[.,]\d+)?/g) ?? [];
}

const SummaryJson = z.object({ paragraphs: z.array(z.string()) });

/** Paragraphs from the model's JSON reply, or (fallback) from plain text split on line breaks. */
function paragraphsOf(text: string): string[] {
  const raw = text.trim().replace(/^```(?:json)?\s*/i, '').replace(/\s*```$/, '');
  try {
    const parsed = SummaryJson.safeParse(JSON.parse(raw));
    if (parsed.success) return parsed.data.paragraphs.map((p) => p.trim()).filter(Boolean);
  } catch {
    /* not JSON: fall through */
  }
  const clean = raw.replace(/\r\n/g, '\n');
  const byBlank = clean.split(/\n\s*\n/).map((p) => p.trim()).filter(Boolean);
  return byBlank.length === 3 ? byBlank : clean.split(/\n+/).map((p) => p.trim()).filter(Boolean);
}

export function validateSummary(text: string, input: SummaryInput): { ok: true; value: string } | { ok: false; error: string } {
  const paragraphs = paragraphsOf(text);
  const clean = paragraphs.join('\n\n');
  if (paragraphs.length !== 3) return { ok: false, error: `Reply with JSON {"paragraphs": [...]} holding exactly 3 paragraphs (got ${paragraphs.length}).` };
  const lengths = paragraphs.map((p) => p.length);
  if (lengths.some((n) => n > SUMMARY_MAX_PARAGRAPH_CHARS)) {
    return { ok: false, error: `Paragraphs are too long (${lengths.join(', ')} characters). Keep each under ${SUMMARY_TARGET_PARAGRAPH_CHARS} characters, at most 3 sentences.` };
  }
  if (clean.split(/\s+/).length > SUMMARY_MAX_WORDS) return { ok: false, error: `Keep it under ${SUMMARY_MAX_WORDS} words.` };
  if (/^\s*[-*#•]/m.test(clean)) return { ok: false, error: 'No bullet points or headings.' };
  const allowed = new Set(numbersIn(JSON.stringify(summaryFacts(input))));
  const invented = numbersIn(clean).filter((n) => !allowed.has(n));
  if (invented.length > 0) return { ok: false, error: `These numbers are not in the facts: ${[...new Set(invented)].join(', ')}. Remove them.` };
  return { ok: true, value: paragraphs.join('\n\n') };
}
