/**
 * RLS and queue tests. Needs DATABASE_URL pointing at an EMPTY Postgres 15+
 * database (CI uses a postgres service container; locally: scripts/pg-test.sh).
 * The Supabase shim + every migration are applied fresh.
 */
import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import pg from 'pg';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';

const url = process.env['DATABASE_URL'];
if (!url) throw new Error('DATABASE_URL is required for DB tests');

const db = new pg.Client({ connectionString: url });
const root = join(__dirname, '..', '..');

let alice: string;
let bob: string;
let aliceAudit: string;
let bobAudit: string;

async function as<T>(role: 'anon' | 'authenticated' | 'service_role', sub: string | null, fn: () => Promise<T>): Promise<T> {
  await db.query('begin');
  try {
    await db.query(`set local role ${role}`);
    await db.query(`select set_config('request.jwt.claims', $1, true)`, [JSON.stringify(sub ? { sub, role } : { role })]);
    const out = await fn();
    await db.query('commit');
    return out;
  } catch (e) {
    await db.query('rollback');
    throw e;
  }
}

beforeAll(async () => {
  await db.connect();
  await db.query('drop schema if exists public cascade; create schema public; drop schema if exists auth cascade;');
  await db.query('grant all on schema public to public');
  await db.query(readFileSync(join(__dirname, 'supabase-shim.sql'), 'utf8'));
  const migrations = readdirSync(join(root, 'supabase', 'migrations')).filter((f) => f.endsWith('.sql')).sort();
  for (const m of migrations) await db.query(readFileSync(join(root, 'supabase', 'migrations', m), 'utf8'));

  alice = (await db.query(`insert into auth.users (email) values ('alice@test.local') returning id`)).rows[0].id;
  bob = (await db.query(`insert into auth.users (email) values ('bob@test.local') returning id`)).rows[0].id;
  aliceAudit = (await db.query(`select audit_id from reserve_audit($1, 'ip-a', 'https://a.example/', 3, 10)`, [alice])).rows[0].audit_id;
  bobAudit = (await db.query(`select audit_id from reserve_audit($1, 'ip-b', 'https://b.example/', 3, 10)`, [bob])).rows[0].audit_id;
});

afterAll(async () => {
  await db.end();
});

describe('RLS', () => {
  it('creates a profile on sign-up', async () => {
    const r = await db.query('select count(*)::int as n from profiles');
    expect(r.rows[0].n).toBe(2);
  });

  it("user A sees only A's audits and steps", async () => {
    const rows = await as('authenticated', alice, async () => (await db.query('select id from audits')).rows);
    expect(rows.map((r) => r.id)).toEqual([aliceAudit]);
    const steps = await as('authenticated', alice, async () => (await db.query('select distinct audit_id from audit_steps')).rows);
    expect(steps.map((r) => r.audit_id)).toEqual([aliceAudit]);
  });

  it("user A cannot read B's audit by id", async () => {
    const rows = await as('authenticated', alice, async () => (await db.query('select id from audits where id = $1', [bobAudit])).rows);
    expect(rows).toEqual([]);
  });

  it('anon sees nothing', async () => {
    const rows = await as('anon', null, async () => (await db.query('select id from audits')).rows);
    expect(rows).toEqual([]);
  });

  it('users cannot write audits directly (quota bypass)', async () => {
    await expect(
      as('authenticated', alice, () => db.query(`insert into audits (user_id, input_url) values ($1, 'https://x.example')`, [alice])),
    ).rejects.toThrow(/permission denied/);
    await expect(as('authenticated', alice, () => db.query(`update audits set score = 100 where id = $1`, [aliceAudit]))).rejects.toThrow(
      /permission denied/,
    );
  });

  it('users cannot touch the queue or call service functions', async () => {
    await expect(as('authenticated', alice, () => db.query('select * from jobs'))).rejects.toThrow(/permission denied/);
    await expect(as('authenticated', alice, () => db.query(`select * from claim_job('evil')`))).rejects.toThrow(/permission denied/);
    await expect(
      as('authenticated', alice, () => db.query(`select * from reserve_audit($1, 'x', 'https://x.example', 999, 999)`, [alice])),
    ).rejects.toThrow(/permission denied/);
  });

  it('a share token exposes exactly that one report and no account data', async () => {
    const token = 'a'.repeat(40);
    await db.query('update audits set share_token = $1 where id = $2', [token, aliceAudit]);
    const report = await as('anon', null, async () => (await db.query('select get_shared_report($1) as r', [token])).rows[0].r);
    expect(report.audit.id).toBe(aliceAudit);
    expect(report.audit.user_id).toBeUndefined();
    expect(report.audit.share_token).toBeUndefined();
    expect(report.steps.every((s: { audit_id: string }) => s.audit_id === aliceAudit)).toBe(true);

    const wrong = await as('anon', null, async () => (await db.query('select get_shared_report($1) as r', ['b'.repeat(40)])).rows[0].r);
    expect(wrong).toBeNull();
    const short = await as('anon', null, async () => (await db.query(`select get_shared_report('') as r`)).rows[0].r);
    expect(short).toBeNull();
    // The token does not grant table access.
    const rows = await as('anon', null, async () => (await db.query('select id from audits')).rows);
    expect(rows).toEqual([]);
  });
});

describe('quota', () => {
  it('enforces the per-user daily limit', async () => {
    const carol = (await db.query(`insert into auth.users (email) values ('carol@test.local') returning id`)).rows[0].id;
    for (let i = 0; i < 3; i++) await db.query(`select * from reserve_audit($1, 'ip-c', 'https://c.example', 3, 10)`, [carol]);
    await expect(db.query(`select * from reserve_audit($1, 'ip-c', 'https://c.example', 3, 10)`, [carol])).rejects.toThrow(/quota_exceeded/);
    const remaining = await as('authenticated', carol, async () => (await db.query('select quota_remaining(3) as n')).rows[0].n);
    expect(remaining).toBe(0);
  });

  it('resets after quota_reset_at', async () => {
    const dan = (await db.query(`insert into auth.users (email) values ('dan@test.local') returning id`)).rows[0].id;
    await db.query(`update profiles set audits_today = 3, quota_reset_at = now() - interval '1 second' where id = $1`, [dan]);
    const r = await db.query(`select * from reserve_audit($1, 'ip-d', 'https://d.example', 3, 10)`, [dan]);
    expect(r.rows[0].remaining).toBe(2);
  });

  it('enforces the per-IP limit across users', async () => {
    const ids: string[] = [];
    for (let i = 0; i < 3; i++) ids.push((await db.query(`insert into auth.users (email) values ($1) returning id`, [`ip${i}@t.local`])).rows[0].id);
    await db.query(`select * from reserve_audit($1, 'shared-ip', 'https://e.example', 3, 2)`, [ids[0]]);
    await db.query(`select * from reserve_audit($1, 'shared-ip', 'https://e.example', 3, 2)`, [ids[1]]);
    await expect(db.query(`select * from reserve_audit($1, 'shared-ip', 'https://e.example', 3, 2)`, [ids[2]])).rejects.toThrow(/ip_rate_limited/);
    const counted = await db.query(`select audits_today from profiles where id = $1`, [ids[2]]);
    expect(counted.rows[0].audits_today).toBe(0); // the failed attempt rolled back
  });
});

describe('job queue', () => {
  it('two workers never claim the same job (SKIP LOCKED)', async () => {
    await db.query('delete from jobs');
    const u = (await db.query(`insert into auth.users (email) values ('q@t.local') returning id`)).rows[0].id;
    await db.query(`select * from reserve_audit($1, 'ip-q', 'https://q1.example', 9, 99)`, [u]);
    await db.query(`select * from reserve_audit($1, 'ip-q', 'https://q2.example', 9, 99)`, [u]);

    const w1 = new pg.Client({ connectionString: url });
    const w2 = new pg.Client({ connectionString: url });
    await Promise.all([w1.connect(), w2.connect()]);
    await w1.query('begin');
    const a = await w1.query(`select * from claim_job('w1')`); // holds its row lock until commit
    const b = await w2.query(`select * from claim_job('w2')`);
    await w1.query('commit');
    const c = await w2.query(`select * from claim_job('w2')`);
    await Promise.all([w1.end(), w2.end()]);

    expect(a.rows).toHaveLength(1);
    expect(b.rows).toHaveLength(1);
    expect(a.rows[0].audit_id).not.toBe(b.rows[0].audit_id);
    expect(c.rows).toHaveLength(0);
  });

  it('heartbeats only succeed for the lock owner', async () => {
    const job = (await db.query(`select audit_id from jobs where locked_by = 'w1'`)).rows[0].audit_id;
    expect((await db.query(`select heartbeat_job($1, 'w1') as ok`, [job])).rows[0].ok).toBe(true);
    expect((await db.query(`select heartbeat_job($1, 'w2') as ok`, [job])).rows[0].ok).toBeNull();
  });

  it('re-queues jobs with a stale heartbeat, and fails them after max attempts', async () => {
    await db.query(`update jobs set heartbeat_at = now() - interval '3 minutes'`);
    await db.query(`update jobs set attempts = 3 where locked_by = 'w2'`);
    const poisoned = (await db.query(`select audit_id from jobs where locked_by = 'w2'`)).rows[0].audit_id;
    const n = (await db.query('select requeue_stale_jobs(120, 3) as n')).rows[0].n;
    expect(n).toBe(1);
    const left = await db.query('select locked_by from jobs');
    expect(left.rows).toEqual([{ locked_by: null }]);
    const failed = await db.query('select status from audits where id = $1', [poisoned]);
    expect(failed.rows[0].status).toBe('failed');
  });

  it('release_job puts a job back without counting the attempt', async () => {
    const claimed = (await db.query(`select * from claim_job('w3')`)).rows[0];
    await db.query(`select release_job($1, 'w3')`, [claimed.audit_id]);
    const row = (await db.query('select locked_by, attempts from jobs where audit_id = $1', [claimed.audit_id])).rows[0];
    expect(row.locked_by).toBeNull();
    expect(row.attempts).toBe(claimed.attempts - 1);
  });
});

describe('stage 2', () => {
  it('new audits get all six steps', async () => {
    const u = (await db.query(`insert into auth.users (email) values ('s2@t.local') returning id`)).rows[0].id;
    const a = (await db.query(`select audit_id from reserve_audit($1, 'ip-s2', 'https://s2.example/', 3, 10)`, [u])).rows[0].audit_id;
    const steps = (await db.query('select step::text from audit_steps where audit_id = $1 order by step', [a])).rows.map((r) => r.step);
    expect(steps.sort()).toEqual(['accessibility', 'checklist_ai', 'fetch', 'performance', 'seo', 'summary']);
  });

  it('find_recent_audit returns only the same user\'s finished audit of that URL within 24h', async () => {
    const u = (await db.query(`insert into auth.users (email) values ('cache@t.local') returning id`)).rows[0].id;
    const other = (await db.query(`insert into auth.users (email) values ('cache2@t.local') returning id`)).rows[0].id;
    const a = (await db.query(`select audit_id from reserve_audit($1, 'ip-c1', 'https://cache.example/', 9, 99)`, [u])).rows[0].audit_id;
    const find = async (user: string, url: string) => (await db.query('select find_recent_audit($1, $2) as id', [user, url])).rows[0].id;
    expect(await find(u, 'https://cache.example/')).toBeNull(); // still queued
    await db.query(`update audits set status = 'complete' where id = $1`, [a]);
    expect(await find(u, 'https://cache.example/')).toBe(a);
    expect(await find(other, 'https://cache.example/')).toBeNull();
    expect(await find(u, 'https://other.example/')).toBeNull();
    await db.query(`update audits set created_at = now() - interval '25 hours' where id = $1`, [a]);
    expect(await find(u, 'https://cache.example/')).toBeNull();
    await expect(as('authenticated', u, () => db.query('select find_recent_audit($1, $2)', [u, 'https://cache.example/']))).rejects.toThrow(/permission denied/);
  });
});

describe('stage 3: cancel', () => {
  async function newAudit(email: string) {
    const u = (await db.query(`insert into auth.users (email) values ($1) returning id`, [email])).rows[0].id;
    const a = (await db.query(`select audit_id from reserve_audit($1, $2, 'https://x.example/', 9, 99)`, [u, `ip-${email}`])).rows[0].audit_id;
    return { u, a };
  }
  const cancel = async (a: string, u: string) => (await db.query('select cancel_audit($1, $2) as r', [a, u])).rows[0].r;

  it('cancels a running audit: status, open steps skipped, job removed', async () => {
    const { u, a } = await newAudit('cx1@t.local');
    await db.query(`update audits set status = 'running' where id = $1`, [a]);
    await db.query(`update audit_steps set status = 'done' where audit_id = $1 and step = 'fetch'`, [a]);
    await db.query(`update audit_steps set status = 'running' where audit_id = $1 and step = 'performance'`, [a]);
    expect(await cancel(a, u)).toBe('cancelled');
    const audit = (await db.query('select status::text, error_code, completed_at from audits where id = $1', [a])).rows[0];
    expect(audit.status).toBe('cancelled');
    expect(audit.error_code).toBe('cancelled');
    expect(audit.completed_at).not.toBeNull();
    const steps = Object.fromEntries((await db.query('select step::text, status::text from audit_steps where audit_id = $1', [a])).rows.map((r) => [r.step, r.status]));
    expect(steps['fetch']).toBe('done');
    expect(steps['performance']).toBe('skipped');
    expect(steps['summary']).toBe('skipped');
    expect((await db.query('select count(*)::int as n from jobs where audit_id = $1', [a])).rows[0].n).toBe(0);
  });

  it("can't cancel someone else's audit or a finished one", async () => {
    const { u, a } = await newAudit('cx2@t.local');
    const { u: other } = await newAudit('cx3@t.local');
    expect(await cancel(a, other)).toBe('not_found');
    await db.query(`update audits set status = 'complete' where id = $1`, [a]);
    expect(await cancel(a, u)).toBe('not_running');
    expect((await db.query('select status::text from audits where id = $1', [a])).rows[0].status).toBe('complete');
  });

  it('a worker finishing late cannot overwrite the cancellation or its steps', async () => {
    const { u, a } = await newAudit('cx4@t.local');
    expect(await cancel(a, u)).toBe('cancelled');
    await db.query(`update audits set status = 'complete', score = 80, error_code = null where id = $1`, [a]);
    await db.query(`update audit_steps set status = 'done' where audit_id = $1`, [a]);
    const audit = (await db.query('select status::text, error_code from audits where id = $1', [a])).rows[0];
    expect(audit).toEqual({ status: 'cancelled', error_code: 'cancelled' });
    const done = (await db.query(`select count(*)::int as n from audit_steps where audit_id = $1 and status = 'done'`, [a])).rows[0].n;
    expect(done).toBe(0);
  });

  it('users cannot call cancel_audit directly', async () => {
    const { u, a } = await newAudit('cx5@t.local');
    await expect(as('authenticated', u, () => db.query('select cancel_audit($1, $2)', [a, u]))).rejects.toThrow(/permission denied/);
  });
});

describe('stage 3: share links', () => {
  it('only the owner can create a token, only for a finished audit, and it is stable', async () => {
    const u = (await db.query(`insert into auth.users (email) values ('sh1@t.local') returning id`)).rows[0].id;
    const other = (await db.query(`insert into auth.users (email) values ('sh2@t.local') returning id`)).rows[0].id;
    const a = (await db.query(`select audit_id from reserve_audit($1, 'ip-sh1', 'https://sh.example/', 9, 99)`, [u])).rows[0].audit_id;
    const make = (who: string) => as('authenticated', who, async () => (await db.query('select create_share_token($1) as t', [a])).rows[0].t);
    await expect(make(u)).rejects.toThrow(/not_finished/);
    await db.query(`update audits set status = 'complete' where id = $1`, [a]);
    await expect(make(other)).rejects.toThrow(/not_found/);
    const t1 = await make(u);
    expect(t1).toMatch(/^[0-9a-f]{64}$/);
    expect(await make(u)).toBe(t1);
    const report = await as('anon', null, async () => (await db.query('select get_shared_report($1) as r', [t1])).rows[0].r);
    expect(report.audit.id).toBe(a);
    await expect(as('anon', null, () => db.query('select create_share_token($1)', [a]))).rejects.toThrow(/permission denied/);
  });
});

describe('stage 3: flags', () => {
  it('owner can flag, re-flag with a new note and remove; others cannot; users read only their own', async () => {
    const u = (await db.query(`insert into auth.users (email) values ('fl1@t.local') returning id`)).rows[0].id;
    const other = (await db.query(`insert into auth.users (email) values ('fl2@t.local') returning id`)).rows[0].id;
    const a = (await db.query(`select audit_id from reserve_audit($1, 'ip-fl', 'https://fl.example/', 9, 99)`, [u])).rows[0].audit_id;
    const c = (await db.query(`insert into check_results (audit_id, check_id, result, confidence, source) values ($1, 'hours_visible', 'pass', 0.9, 'ai') returning id`, [a])).rows[0].id;
    const flag = async (who: string, note: string | null, remove = false) => (await db.query('select flag_check($1, $2, $3, $4) as r', [c, who, note, remove])).rows[0].r;

    expect(await flag(other, 'nope')).toBe('not_found');
    expect(await flag(u, 'Class timetable, not opening hours')).toBe('flagged');
    expect(await flag(u, '  ')).toBe('flagged');
    const rows = (await db.query('select note from flags where check_result_id = $1', [c])).rows;
    expect(rows).toEqual([{ note: null }]);

    const mine = await as('authenticated', u, async () => (await db.query('select count(*)::int as n from flags')).rows[0].n);
    const theirs = await as('authenticated', other, async () => (await db.query('select count(*)::int as n from flags')).rows[0].n);
    expect([mine, theirs]).toEqual([1, 0]);

    expect(await flag(u, null, true)).toBe('removed');
    expect((await db.query('select count(*)::int as n from flags where check_result_id = $1', [c])).rows[0].n).toBe(0);
    await expect(as('authenticated', u, () => db.query('select flag_check($1, $2, null, false)', [c, u]))).rejects.toThrow(/permission denied/);
  });
});

describe('stage 3: print token', () => {
  it('a valid, unexpired print token reads exactly that report; wrong, missing or expired tokens read nothing', async () => {
    const u = (await db.query(`insert into auth.users (email) values ('pr1@t.local') returning id`)).rows[0].id;
    const a = (await db.query(`select audit_id from reserve_audit($1, 'ip-pr', 'https://pr.example/', 9, 99)`, [u])).rows[0].audit_id;
    const t = 'c'.repeat(64);
    const read = (token: string | null) => as('anon', null, async () => (await db.query('select get_print_report($1, $2) as r', [a, token])).rows[0].r);
    expect(await read(t)).toBeNull();
    await db.query(`update audits set print_token = $1, print_token_expires_at = now() + interval '5 minutes', share_token = $2 where id = $3`, [t, 'd'.repeat(64), a]);
    const r = await read(t);
    expect(r.audit.id).toBe(a);
    for (const k of ['user_id', 'share_token', 'print_token', 'screenshot_path', 'html_path']) expect(r.audit[k]).toBeUndefined();
    expect(await read('e'.repeat(64))).toBeNull();
    expect(await read(null)).toBeNull();
    const shared = await as('anon', null, async () => (await db.query('select get_shared_report($1) as r', ['d'.repeat(64)])).rows[0].r);
    expect(shared.audit.print_token).toBeUndefined();
    await db.query(`update audits set print_token_expires_at = now() - interval '1 second' where id = $1`, [a]);
    expect(await read(t)).toBeNull();
  });
});

describe('stage 4: list_sites', () => {
  it('groups all of the caller’s runs by site, newest site first, and sees only their own', async () => {
    const u = (await db.query(`insert into auth.users (email) values ('ls1@t.local') returning id`)).rows[0].id;
    const other = (await db.query(`insert into auth.users (email) values ('ls2@t.local') returning id`)).rows[0].id;
    const add = async (owner: string, url: string, status: string, score: number | null, minutesAgo: number) =>
      db.query(
        `insert into audits (user_id, input_url, status, score, screenshot_path, created_at) values ($1, $2, $3, $4, $5, now() - make_interval(mins => $6))`,
        [owner, url, status, score, score === null ? null : `${owner}/x/shot.png`, minutesAgo],
      );
    // 60 runs of one site, so a 50-row page would have hidden the second site.
    for (let i = 0; i < 60; i++) await add(u, i % 2 ? 'https://www.A.example/' : 'http://a.example', 'complete', 50 + i % 10, 100 + i);
    await add(u, 'https://b.example/path/', 'cancelled', null, 1000);
    await add(u, 'https://a.example', 'cancelled', null, 5);
    await add(other, 'https://c.example', 'complete', 90, 1);

    const rows = await as('authenticated', u, async () => (await db.query('select * from list_sites()')).rows);
    expect(rows.map((r) => r.site)).toEqual(['a.example', 'b.example/path']);
    const a = rows[0];
    expect(a.runs).toBe(61);
    expect(a.latest_status).toBe('cancelled');
    expect(Number(a.finished_score)).toBe(50);
    expect(a.scores).toHaveLength(60);
    expect(a.screenshot_path).toBe(`${u}/x/shot.png`);
    expect(rows[1].finished_id).toBeNull();
    expect(rows[1].scores).toEqual([]);
    await expect(as('anon', null, () => db.query('select * from list_sites()'))).rejects.toThrow(/permission denied/);
  });
});

describe('stage 5: admin_stats', () => {
  it('only admins can read it, and it counts every user’s audits', async () => {
    const admin = (await db.query(`insert into auth.users (email) values ('adm@t.local') returning id`)).rows[0].id;
    const user = (await db.query(`insert into auth.users (email) values ('usr@t.local') returning id`)).rows[0].id;
    await db.query(`insert into app_admins (user_id) values ($1)`, [admin]);
    for (const [status, ms, code] of [['complete', 30000, null], ['complete', 40000, null], ['failed', null, 'fetch_timeout'], ['cancelled', null, null]] as const) {
      await db.query(`insert into audits (user_id, input_url, status, duration_ms, error_code) values ($1, 'https://s.example', $2, $3, $4)`, [user, status, ms, code]);
    }
    await expect(as('authenticated', user, () => db.query('select admin_stats(7)'))).rejects.toThrow(/forbidden/);
    await expect(as('anon', null, () => db.query('select admin_stats(7)'))).rejects.toThrow(/permission denied/);
    await expect(as('authenticated', user, () => db.query('select * from app_admins'))).rejects.toThrow(/permission denied/);
    const s = (await as('authenticated', admin, () => db.query('select admin_stats(7) as s'))).rows[0].s;
    expect(s.days).toHaveLength(7);
    expect(s.totals.finished).toBeGreaterThanOrEqual(2);
    expect(s.totals.failed).toBeGreaterThanOrEqual(1);
    expect(s.errors.find((e: { code: string }) => e.code === 'fetch_timeout')).toBeTruthy();
    expect(Number(s.totals.p50_ms)).toBeGreaterThan(0);
    for (const k of ['prev', 'steps', 'ai', 'budget', 'queue', 'workers', 'recent']) expect(s).toHaveProperty(k);
    expect(s.recent.length).toBeGreaterThanOrEqual(4);
    await expect(as('authenticated', user, () => db.query('select * from worker_status'))).rejects.toThrow(/permission denied/);
  });
});
