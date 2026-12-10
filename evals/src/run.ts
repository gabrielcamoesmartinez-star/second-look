/**
 * pnpm eval
 * Runs the real checklist (rules + the real model) over every snapshot, compares
 * with the hand labels, and writes evals/results.md: accuracy per check, unsure
 * rate and cost. Costs money: run it from the manual GitHub Action or locally.
 * Needs ANTHROPIC_API_KEY and CLAUDE_MODEL.
 */
import { writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { CHECKS, CONFIDENCE_THRESHOLD, type CheckResult } from '@second-look/shared';
import { mergeChecklist, runRuleChecks, type AiChecklistOutput, type AiOutcome } from '@second-look/shared/checklist.ts';
import { costUsd, createAnthropicClient } from '@second-look/worker/ai/anthropic.ts';
import { emptyUsage, runAiChecklist } from '@second-look/worker/ai/steps.ts';
import { EVALS_DIR, listDisagreements, listSnapshots, loadLabels, loadSnapshot, pct, scoreEval } from './lib.ts';

const apiKey = process.env['ANTHROPIC_API_KEY'];
const model = process.env['CLAUDE_MODEL'];
if (!apiKey || !model) {
  console.error('Set ANTHROPIC_API_KEY and CLAUDE_MODEL.');
  process.exit(1);
}
const pricing = {
  inputPerMTok: Number(process.env['AI_INPUT_USD_PER_MTOK'] ?? '0.1'),
  outputPerMTok: Number(process.env['AI_OUTPUT_USD_PER_MTOK'] ?? '0.5'),
};
const ai = createAnthropicClient({ apiKey, model });
const ids = listSnapshots();
if (ids.length === 0) {
  console.error('No snapshots in evals/snapshots. Run pnpm eval:snapshot first.');
  process.exit(1);
}

const usage = emptyUsage();
type Row = { id: string; results: CheckResult[]; labels: ReturnType<typeof loadLabels>; retried: boolean; invalid: boolean; ai: AiChecklistOutput | null; byThreshold: Map<number, CheckResult[]> };
const rows: Row[] = [];
// The same AI answers merged at other thresholds, to see whether the live threshold is too strict. No extra API calls.
const THRESHOLDS = [0.5, 0.6, CONFIDENCE_THRESHOLD, 0.8].filter((t, i, a) => a.indexOf(t) === i).sort((a, b) => a - b);
for (const id of ids) {
  const snap = loadSnapshot(id);
  const page = { html: snap.html, visibleText: snap.visibleText, candidates: snap.candidates };
  const findings = runRuleChecks(page);
  const r = await runAiChecklist(ai, page, findings, snap.firstScreenPng, usage);
  const outcome: AiOutcome = r.ok ? { kind: 'answered', output: r.value } : { kind: 'invalid', error: r.error };
  rows.push({
    id,
    results: mergeChecklist(page, findings, outcome),
    labels: loadLabels(id),
    retried: r.ok && r.retried,
    invalid: !r.ok,
    ai: r.ok ? r.value : null,
    byThreshold: new Map(THRESHOLDS.map((t) => [t, mergeChecklist(page, findings, outcome, t)])),
  });
  console.log(`${id}: ${r.ok ? 'ok' : `invalid (${r.error.slice(0, 80)})`}`);
}

const stats = scoreEval(rows);
const cost = costUsd(pricing, usage.inputTokens, usage.outputTokens);
const labelledSites = rows.filter((r) => r.labels && Object.values(r.labels.labels).some((v) => v !== null)).length;
// Who labelled what, so nobody mistakes an unreviewed draft for human ground truth.
const byLabeller = new Map<string, number>();
for (const r of rows) {
  if (!r.labels) continue;
  const who = r.labels.labelled_by ?? 'unknown';
  byLabeller.set(who, (byLabeller.get(who) ?? 0) + 1);
}
const labelledBy = [...byLabeller].map(([who, n]) => `${n} × ${who}`).join(' · ');
// Reviewed means a person signed it off ("Claude draft, checked by Gabriel"); a draft or unknown labeller is not.
const isReviewed = (who: string) => /\bchecked by\b/i.test(who) && !/\bnot yet checked\b/i.test(who);
const unreviewed = [...byLabeller.keys()].some((who) => !isReviewed(who) && /draft|unknown|claude/i.test(who));
const lines = [
  '# Eval results',
  '',
  `Run: ${new Date().toISOString()} · model \`${model}\` · ${rows.length} snapshots (${labelledSites} with labels)`,
  '',
  `Cost: $${cost.toFixed(4)} for ${usage.calls} calls (${usage.inputTokens} input / ${usage.outputTokens} output tokens) · $${(cost / rows.length).toFixed(5)} per site`,
  `Invalid AI output after retry: ${rows.filter((r) => r.invalid).length} · needed a retry: ${rows.filter((r) => r.retried).length}`,
  '',
  `Labels: ${labelledBy || 'none'}`,
  '',
  unreviewed
    ? '> **Caution:** some labels are an AI draft that no human has reviewed yet. Accuracy below compares one AI against another and may overstate it. Review `evals/labels/*.json` and run again.\n'
    : '',
  labelledSites === 0 ? '> No labels filled in yet, so accuracy can\'t be measured. Fill in `evals/labels/*.json` and run again.\n' : '',
  '| Check | Source | Accuracy (decided vs labels) | Labelled | Unsure (labelled) | Unsure (all) |',
  '|---|---|---|---|---|---|',
  ...CHECKS.map((c) => {
    const s = stats[c.id];
    return `| ${c.name} | ${c.source} | ${pct(s.correct, s.labelled - s.unsure)} | ${s.labelled} | ${pct(s.unsure, s.labelled)} | ${pct(s.unsureAll, s.total)} |`;
  }),
  '',
  'Accuracy counts only decided answers (pass/fail) against labels; unsure answers are reported separately and not scored either way.',
  '',
  ...thresholdLines(),
  ...disagreementLines(),
];
function thresholdLines(): string[] {
  const aiChecks = CHECKS.filter((c) => c.source !== 'rule');
  const head = ['| Threshold', ...aiChecks.map((c) => c.name)].join(' | ') + ' |';
  const lines = THRESHOLDS.map((t) => {
    const s = scoreEval(rows.map((r) => ({ id: r.id, labels: r.labels, results: r.byThreshold.get(t) ?? [] })));
    const cells = aiChecks.map((c) => `${pct(s[c.id].correct, s[c.id].labelled - s[c.id].unsure)} · ${pct(s[c.id].unsure, s[c.id].labelled)} unsure`);
    return `| ${t.toFixed(1)}${t === CONFIDENCE_THRESHOLD ? ' (live)' : ''} | ${cells.join(' | ')} |`;
  });
  return [
    '## Confidence threshold',
    '',
    'The AI always picks pass or fail; below the threshold the answer is shown as unsure. Same answers, different thresholds (accuracy · unsure rate, labelled sites):',
    '',
    head,
    `|---|${aiChecks.map(() => '---').join('|')}|`,
    ...lines,
    '',
  ];
}

function disagreementLines(): string[] {
  const diffs = listDisagreements(rows);
  if (diffs.length === 0) return [];
  const name = new Map(CHECKS.map((c) => [c.id, c.name]));
  const cell = (t: string) => t.replace(/\s+/g, ' ').replace(/\|/g, '\\|').slice(0, 160);
  return [
    '## Where the run and the labels differ',
    '',
    `${diffs.filter((d) => d.result !== 'unsure').length} wrong · ${diffs.filter((d) => d.result === 'unsure').length} unsure. Either the checker or the label is wrong: open the snapshot and the label file for each one.`,
    '',
    '| Check | Site | Label | Run said | AI leaned (confidence) | Evidence from the run |',
    '|---|---|---|---|---|---|',
    ...diffs.map((d) => `| ${name.get(d.check) ?? d.check} | ${d.site} | ${d.label} | ${d.result} | ${d.leaned ? `${d.leaned.result} (${d.leaned.confidence.toFixed(2)})` : '—'} | ${cell(d.evidence)} |`),
    '',
  ];
}
writeFileSync(join(EVALS_DIR, 'results.md'), lines.filter((l, i) => !(l === '' && lines[i - 1] === '')).join('\n'));
console.log(`\nWrote evals/results.md · cost $${cost.toFixed(4)}`);
