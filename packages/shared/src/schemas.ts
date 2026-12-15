import { z } from 'zod';

export const AuditStatus = z.enum(['queued', 'running', 'complete', 'partial', 'failed', 'cancelled']);
export type AuditStatus = z.infer<typeof AuditStatus>;

export const StepName = z.enum(['fetch', 'accessibility', 'performance', 'seo', 'checklist_ai', 'summary']);
export type StepName = z.infer<typeof StepName>;
/** Steps the pipeline runs, in order. */
export const PIPELINE_STEPS: readonly StepName[] = ['fetch', 'performance', 'accessibility', 'seo', 'checklist_ai', 'summary'];
/** @deprecated use PIPELINE_STEPS */
export const STAGE1_STEPS = PIPELINE_STEPS;

export const StepStatus = z.enum(['queued', 'running', 'retrying', 'done', 'failed', 'skipped']);
export type StepStatus = z.infer<typeof StepStatus>;

export const MAX_STEP_ATTEMPTS = 3;

/* ---------- API: create-audit ---------- */

export const CreateAuditRequest = z.object({
  url: z.string().min(1).max(2048),
  force: z.boolean().optional().default(false),
});
export type CreateAuditRequest = z.infer<typeof CreateAuditRequest>;

export const CreateAuditResponse = z.union([
  z.object({
    ok: z.literal(true),
    auditId: z.string().uuid(),
    normalisedUrl: z.string(),
    addedScheme: z.boolean(),
    remaining: z.number().int(),
    /** True when a result from the last 24h was returned instead of a new audit (no quota used). */
    cached: z.boolean().optional(),
  }),
  z.object({ ok: z.literal(false), code: z.string(), message: z.string() }),
]);
export type CreateAuditResponse = z.infer<typeof CreateAuditResponse>;

/* ---------- API: cancel-audit ---------- */

export const CancelAuditRequest = z.object({ auditId: z.string().uuid() });
export type CancelAuditRequest = z.infer<typeof CancelAuditRequest>;

/** The user types DELETE to confirm; anything else is refused. */
export const DeleteAccountRequest = z.object({ confirm: z.literal('DELETE') });
export type DeleteAccountRequest = z.infer<typeof DeleteAccountRequest>;

export const ApiResult = z.union([
  z.object({ ok: z.literal(true) }),
  z.object({ ok: z.literal(false), code: z.string(), message: z.string() }),
]);
export type ApiResult = z.infer<typeof ApiResult>;

/* ---------- API: flag-check ---------- */

export const FlagCheckRequest = z.object({
  checkResultId: z.string().uuid(),
  note: z.string().max(1000).optional(),
  remove: z.boolean().optional().default(false),
});
export type FlagCheckRequest = z.infer<typeof FlagCheckRequest>;

export const FlagRow = z.object({ check_result_id: z.string().uuid(), note: z.string().nullable() });
export type FlagRow = z.infer<typeof FlagRow>;

/* ---------- Database rows (read by the web app) ---------- */

export const Box = z.object({ x: z.number(), y: z.number(), w: z.number(), h: z.number() });
export type Box = z.infer<typeof Box>;

export const SeoCheck = z.object({
  id: z.string(),
  label: z.string(),
  result: z.enum(['pass', 'fail']),
  detail: z.string(),
});
export type SeoCheck = z.infer<typeof SeoCheck>;

export const PageSpeedSummary = z.object({
  score: z.number().min(0).max(100),
  audits: z.array(
    z.object({ id: z.string(), title: z.string(), score: z.number().nullable(), displayValue: z.string().nullable() }),
  ),
});
export type PageSpeedSummary = z.infer<typeof PageSpeedSummary>;

export const CategoryScores = z
  .object({
    performance: PageSpeedSummary.optional(),
    accessibility: PageSpeedSummary.optional(),
    seo: z.object({ score: z.number().min(0).max(100), checks: z.array(SeoCheck) }).optional(),
    /** Overall score breakdown (Stage 2). */
    breakdown: z
      .object({
        categories: z.record(
          z.string(),
          z.object({ score: z.number().nullable(), weight: z.number(), effectiveWeight: z.number(), reason: z.string().optional() }),
        ),
        missing: z.array(z.string()),
      })
      .optional(),
  })
  .passthrough();
export type CategoryScores = z.infer<typeof CategoryScores>;

export const AuditRow = z.object({
  id: z.string().uuid(),
  user_id: z.string().uuid(),
  input_url: z.string(),
  final_url: z.string().nullable(),
  checklist: z.string(),
  status: AuditStatus,
  error_code: z.string().nullable(),
  error_message: z.string().nullable(),
  score: z.number().nullable(),
  category_scores: CategoryScores.nullable(),
  summary: z.string().nullable(),
  screenshot_path: z.string().nullable(),
  html_path: z.string().nullable(),
  pdf_path: z.string().nullable(),
  share_token: z.string().nullable(),
  duration_ms: z.number().nullable(),
  ai_input_tokens: z.number().nullable(),
  ai_output_tokens: z.number().nullable(),
  ai_cost_usd: z.coerce.number().nullable(),
  created_at: z.string(),
  completed_at: z.string().nullable(),
  /** Site's own files its server refused (401/403/429/503) during capture; null on older audits. */
  capture_refused_count: z.number().int().nullable().optional(),
});
export type AuditRow = z.infer<typeof AuditRow>;

/** What a public share link exposes: no owner, token, storage paths or AI cost. */
export const SharedAuditRow = AuditRow.omit({
  user_id: true,
  share_token: true,
  html_path: true,
  screenshot_path: true,
  pdf_path: true,
  ai_input_tokens: true,
  ai_output_tokens: true,
  ai_cost_usd: true,
});
export type SharedAuditRow = z.infer<typeof SharedAuditRow>;

/** One row of list_sites(): a site and its runs, aggregated over all of the user's audits. */
export const SiteRow = z.object({
  site: z.string(),
  runs: z.number().int(),
  latest_id: z.string().uuid(),
  latest_status: AuditStatus,
  latest_at: z.string(),
  input_url: z.string(),
  finished_id: z.string().uuid().nullable(),
  finished_score: z.coerce.number().nullable(),
  finished_at: z.string().nullable(),
  screenshot_path: z.string().nullable(),
  scores: z.array(z.coerce.number()),
});
export type SiteRow = z.infer<typeof SiteRow>;

export const AuditStepRow = z.object({
  audit_id: z.string().uuid(),
  step: StepName,
  status: StepStatus,
  attempt: z.number().int(),
  started_at: z.string().nullable(),
  finished_at: z.string().nullable(),
  error_code: z.string().nullable(),
  detail: z.string().nullable(),
});
export type AuditStepRow = z.infer<typeof AuditStepRow>;

/* ---------- Worker: candidate elements collected from the page ---------- */

export const CandidateKind = z.enum(['tel', 'booking', 'contact', 'form', 'review_widget', 'jsonld']);
export const Candidate = z.object({
  id: z.string(),
  kind: CandidateKind,
  text: z.string().max(200),
  selector: z.string(),
  /** Absolute CSS pixels on the full mobile page. */
  rect: z.object({ x: z.number(), y: z.number(), width: z.number(), height: z.number() }),
  visible: z.boolean(),
  /** On the first screen, but an overlay or sticky bar sits over it there (it can still be seen by scrolling). */
  covered: z.boolean().optional(),
  fieldCount: z.number().int().optional(),
});
export type Candidate = z.infer<typeof Candidate>;

/* ---------- Check results and fixes (read by the web app) ---------- */

export const CheckResultRow = z.object({
  id: z.string().uuid(),
  audit_id: z.string().uuid(),
  check_id: z.string(),
  result: z.enum(['pass', 'fail', 'unsure', 'not_applicable']),
  confidence: z.coerce.number(),
  evidence: z.string(),
  evidence_selector: z.string().nullable(),
  box: Box.nullable(),
  source: z.enum(['rule', 'ai', 'rule+ai']),
});
export type CheckResultRow = z.infer<typeof CheckResultRow>;

export const FixRow = z.object({
  audit_id: z.string().uuid(),
  rank: z.number().int(),
  title: z.string(),
  why: z.string(),
  evidence: z.string(),
  impact: z.enum(['high', 'medium', 'low']),
  effort: z.number().int(),
  category: z.string(),
  check_ids: z.array(z.string()),
});
export type FixRow = z.infer<typeof FixRow>;

/** One report without account data: what share links and the print page read. */
export const ReportData = z.object({ audit: SharedAuditRow, steps: z.array(AuditStepRow), checks: z.array(CheckResultRow), fixes: z.array(FixRow) });
export type ReportData = z.infer<typeof ReportData>;

export const SharedReportResponse = z.union([
  z.object({
    ok: z.literal(true),
    report: ReportData,
    screenshotUrl: z.string().nullable(),
  }),
  z.object({ ok: z.literal(false), code: z.string(), message: z.string() }),
]);
export type SharedReportResponse = z.infer<typeof SharedReportResponse>;
