/**
 * The pipeline talks to the outside world only through these interfaces.
 * Production wires them to Supabase and Google; integration tests wire them
 * to in-memory fakes and recorded responses.
 */
import type { CategoryScores, CheckResult, ErrorCode, RankedFix, StepName, StepStatus } from '@second-look/shared';

export interface StepUpdate {
  status: StepStatus;
  attempt?: number;
  error_code?: ErrorCode | null;
  detail?: string | null;
}

export interface AuditPatch {
  status?: 'running' | 'complete' | 'partial' | 'failed' | 'cancelled';
  final_url?: string | null;
  error_code?: ErrorCode | null;
  error_message?: string | null;
  category_scores?: CategoryScores;
  screenshot_path?: string | null;
  html_path?: string | null;
  duration_ms?: number;
  completed_at?: string;
  score?: number | null;
  summary?: string | null;
  ai_input_tokens?: number;
  ai_output_tokens?: number;
  ai_cost_usd?: number;
  capture_refused_count?: number;
  pdf_path?: string | null;
  print_token?: string | null;
  print_token_expires_at?: string | null;
}

export interface AuditRecord {
  id: string;
  user_id: string;
  input_url: string;
  status: string;
}

export interface Store {
  getAudit(id: string): Promise<AuditRecord | null>;
  updateAudit(id: string, patch: AuditPatch): Promise<void>;
  updateStep(id: string, step: StepName, update: StepUpdate): Promise<void>;
  /** Replace all check results for the audit (idempotent). */
  saveCheckResults(id: string, results: CheckResult[]): Promise<void>;
  /** Replace all fixes for the audit (idempotent). */
  saveFixes(id: string, fixes: RankedFix[]): Promise<void>;
  /** Today's (UTC) total AI spend in USD. */
  getAiSpendToday(): Promise<number>;
  addAiSpend(usd: number): Promise<void>;
}

export interface BlobStore {
  put(path: string, body: Buffer, contentType: string): Promise<void>;
}

/** What the retention sweep needs. */
export interface RetentionStore {
  /** Audits created before `beforeIso`, oldest first. */
  listExpired(beforeIso: string, limit: number): Promise<Array<{ id: string; user_id: string }>>;
  deleteAudit(id: string): Promise<void>;
}

export interface BlobRemover {
  /** Delete every file directly under `prefix` (e.g. "user/audit/"). Returns how many were deleted. */
  removePrefix(prefix: string): Promise<number>;
}

export interface PageSpeedClient {
  run(url: string, signal?: AbortSignal): Promise<unknown>;
}

export interface Logger {
  info(msg: string, fields?: Record<string, unknown>): void;
  warn(msg: string, fields?: Record<string, unknown>): void;
  error(msg: string, fields?: Record<string, unknown>): void;
  child(fields: Record<string, unknown>): Logger;
}
