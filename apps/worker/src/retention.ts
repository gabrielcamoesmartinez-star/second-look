/**
 * 90-day retention: deletes each expired audit's stored files, then the audit
 * row (steps, checks, fixes, flags and the queue row go with it by cascade).
 * Files go first: if that fails the row stays, so the next sweep retries and
 * no file is ever left without its audit.
 */
import { RETENTION_DAYS } from '@second-look/shared';
import type { BlobRemover, Logger, RetentionStore } from './ports.ts';

export interface SweepResult {
  audits: number;
  files: number;
  failed: number;
}

export async function sweepExpired(
  deps: { store: RetentionStore; blobs: BlobRemover; log: Logger },
  now: Date = new Date(),
  opts: { days?: number; batch?: number; maxBatches?: number } = {},
): Promise<SweepResult> {
  const days = opts.days ?? RETENTION_DAYS;
  const batch = opts.batch ?? 50;
  const maxBatches = opts.maxBatches ?? 20;
  const before = new Date(now.getTime() - days * 86_400_000).toISOString();
  const result: SweepResult = { audits: 0, files: 0, failed: 0 };
  const failedIds = new Set<string>();

  for (let i = 0; i < maxBatches; i++) {
    const expired = (await deps.store.listExpired(before, batch + failedIds.size)).filter((a) => !failedIds.has(a.id));
    if (expired.length === 0) break;
    for (const a of expired) {
      try {
        result.files += await deps.blobs.removePrefix(`${a.user_id}/${a.id}/`);
        await deps.store.deleteAudit(a.id);
        result.audits++;
      } catch (e) {
        failedIds.add(a.id);
        result.failed++;
        deps.log.warn('retention: could not delete audit', { audit_id: a.id, err: e instanceof Error ? e.message.slice(0, 300) : String(e) });
      }
    }
    if (expired.length < batch) break;
  }
  if (result.audits || result.failed) deps.log.info('retention sweep', { ...result, before });
  return result;
}
