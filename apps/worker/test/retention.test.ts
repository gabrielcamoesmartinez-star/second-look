import { describe, expect, it } from 'vitest';
import { silentLogger } from '../src/log.ts';
import { sweepExpired } from '../src/retention.ts';
import type { BlobRemover, RetentionStore } from '../src/ports.ts';

const NOW = new Date('2026-12-12T12:00:00Z');
const daysAgo = (d: number) => new Date(NOW.getTime() - d * 86_400_000).toISOString();

function fakes(audits: Array<{ id: string; user_id: string; created_at: string }>, failRemoveFor = new Set<string>()) {
  const rows = new Map(audits.map((a) => [a.id, a]));
  const files = new Map<string, string[]>(audits.map((a) => [`${a.user_id}/${a.id}/`, ['mobile-first-screen.png', 'page.html', 'report.pdf']]));
  const store: RetentionStore = {
    async listExpired(before, limit) {
      return [...rows.values()].filter((a) => a.created_at < before).sort((a, b) => a.created_at.localeCompare(b.created_at)).slice(0, limit).map(({ id, user_id }) => ({ id, user_id }));
    },
    async deleteAudit(id) {
      rows.delete(id);
    },
  };
  const blobs: BlobRemover = {
    async removePrefix(prefix) {
      if ([...failRemoveFor].some((id) => prefix.includes(id))) throw new Error('storage down');
      const n = files.get(prefix)?.length ?? 0;
      files.delete(prefix);
      return n;
    },
  };
  return { store, blobs, rows, files };
}

describe('90-day retention', () => {
  it('deletes audits older than 90 days and their files; keeps newer ones', async () => {
    const f = fakes([
      { id: 'old1', user_id: 'u1', created_at: daysAgo(91) },
      { id: 'old2', user_id: 'u2', created_at: daysAgo(200) },
      { id: 'new1', user_id: 'u1', created_at: daysAgo(89) },
    ]);
    const r = await sweepExpired({ store: f.store, blobs: f.blobs, log: silentLogger }, NOW);
    expect(r).toEqual({ audits: 2, files: 6, failed: 0 });
    expect([...f.rows.keys()]).toEqual(['new1']);
    expect([...f.files.keys()]).toEqual(['u1/new1/']);
  });

  it('if the files cannot be deleted, the audit row stays (retried next sweep) and the rest still go', async () => {
    const f = fakes(
      [
        { id: 'stuck', user_id: 'u1', created_at: daysAgo(120) },
        { id: 'old', user_id: 'u1', created_at: daysAgo(100) },
      ],
      new Set(['stuck']),
    );
    const r = await sweepExpired({ store: f.store, blobs: f.blobs, log: silentLogger }, NOW, { batch: 1 });
    expect(r).toEqual({ audits: 1, files: 3, failed: 1 });
    expect([...f.rows.keys()]).toEqual(['stuck']);
    expect(f.files.has('u1/stuck/')).toBe(true);
  });

  it('works through more than one batch', async () => {
    const f = fakes(Array.from({ length: 7 }, (_, i) => ({ id: `a${i}`, user_id: 'u', created_at: daysAgo(95 + i) })));
    const r = await sweepExpired({ store: f.store, blobs: f.blobs, log: silentLogger }, NOW, { batch: 3 });
    expect(r.audits).toBe(7);
    expect(f.rows.size).toBe(0);
  });
});
