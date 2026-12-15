import { CONFIDENCE_THRESHOLD, StepName } from '@second-look/shared';
import { useEffect, useState, type ReactNode } from 'react';
import { Link } from 'react-router';
import { adminStats, type AdminStats as Stats } from '../lib/api.ts';
import { siteLabel } from '../lib/home.ts';
import { checkName } from '../lib/report.ts';
import { STEP_LABELS } from '../lib/running.ts';
import { NotFound } from './Legal.tsx';

const RANGES = [7, 30, 90] as const;
/** A worker that hasn't reported for this long is shown as offline. */
const WORKER_OFFLINE_S = 180;

/** /admin/stats: Gabriel's account only (app_admins). Everyone else sees the 404 page. */
export function AdminStats() {
  const [days, setDays] = useState<(typeof RANGES)[number]>(30);
  const [stats, setStats] = useState<Stats | 'forbidden' | 'error' | null>(null);

  useEffect(() => {
    let live = true;
    setStats(null);
    adminStats(days).then(
      (s) => live && setStats(s),
      () => live && setStats('error'),
    );
    return () => {
      live = false;
    };
  }, [days]);

  if (stats === 'forbidden') return <NotFound />;
  const s = stats && stats !== 'error' ? stats : null;

  return (
    <main className="mx-auto max-w-[1180px] px-5 pb-24 pt-6 sm:px-10 sm:pt-10">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <p className="eyebrow">Admin · private</p>
          <h1 className="mt-3 text-[30px] font-medium tracking-[-.03em] sm:text-[36px]">Stats</h1>
          {s && (
            <p className="mt-1 text-sm text-muted">
              Last {days} days, since {fmtDay(s.since)} (UTC) · all users ·{' '}
              {s.prev.audits === 0 ? `no audits in the ${days} days before, so no comparison yet` : `compared with the ${days} days before`}
            </p>
          )}
        </div>
        <div role="group" aria-label="Range" className="flex gap-1.5 rounded-full border border-white/[.08] bg-white/[.04] p-[5px]">
          {RANGES.map((r) => (
            <button
              key={r}
              type="button"
              aria-pressed={days === r}
              onClick={() => setDays(r)}
              className={`rounded-full px-4 py-[7px] text-[13.5px] ${days === r ? 'bg-white/[.14] text-white' : 'text-muted hover:text-white'}`}
            >
              {r} days
            </button>
          ))}
        </div>
      </div>

      {stats === 'error' && <p role="alert" className="mt-8 text-fail">Couldn’t load the stats.</p>}
      {!stats && <div aria-busy="true" className="mt-8 h-[640px] animate-pulse rounded-[20px] border border-white/10 bg-white/[.02] motion-reduce:animate-none" />}
      {s && <Body s={s} />}
    </main>
  );
}

function Body({ s }: { s: Stats }) {
  const t = s.totals;
  const decided = t.finished + t.failed;
  const rate = decided ? t.finished / decided : null;
  const prevDecided = s.prev.finished + s.prev.failed;
  const prevRate = prevDecided ? s.prev.finished / prevDecided : null;
  const noPrev = s.prev.audits === 0;

  return (
    <>
      <dl className="mt-8 grid grid-cols-2 gap-3 md:grid-cols-3 lg:grid-cols-5">
        <Tile label="Audits" value={String(t.audits)} delta={noPrev ? null : pct(t.audits, s.prev.audits)} note={`${t.users} ${t.users === 1 ? 'user' : 'users'} · ${t.cancelled} cancelled`} />
        <Tile
          label="Success rate"
          value={rate === null ? '—' : `${Math.round(rate * 100)}%`}
          delta={rate === null || prevRate === null ? null : { text: `${pts(rate - prevRate)} pts`, good: rate >= prevRate }}
          note={`${t.finished} finished · ${t.failed} failed`}
         
        />
        <Tile
          label="Duration p50"
          value={secs(t.p50_ms)}
          delta={t.p50_ms === null || s.prev.p50_ms === null ? null : { ...pct(t.p50_ms, s.prev.p50_ms), good: t.p50_ms <= s.prev.p50_ms }}
          note={`p95 ${secs(t.p95_ms)}`}
         
        />
        <Tile label="AI spend" value={usd(t.ai_usd)} delta={noPrev ? null : { ...pct(t.ai_usd, s.prev.ai_usd), good: t.ai_usd <= s.prev.ai_usd }} note={t.finished ? `${usd(t.ai_usd / t.finished, 4)} per finished audit` : '—'} />
        <Tile
          label="AI unsure"
          value={s.ai.answers ? `${Math.round((s.ai.unsure / s.ai.answers) * 100)}%` : '—'}
          note={`${s.ai.unsure} of ${s.ai.answers} answers · ${s.ai.flags} flagged`}
        />
      </dl>

      <div className="mt-4 grid gap-4 lg:grid-cols-2">
        <Budget s={s} />
        <Health s={s} />
      </div>

      <Panel title="Audits per day" right={<Legend />}>
        <PerDay days={s.days} />
      </Panel>

      <div className="grid gap-4 lg:grid-cols-[1.15fr_.85fr]">
        <Panel title="Where the time goes" right={<span className="font-mono text-[11px] text-dim">AVERAGE · P95 TICK</span>}>
          <Steps steps={s.steps} />
          <p className="mt-4 text-[12.5px] text-muted">Speed and accessibility come from the same Google PageSpeed run, so they overlap: together they take about as long as one of them.</p>
        </Panel>
        <Panel title="How sure the AI is" right={<span className="font-mono text-[11px] text-dim">UNSURE · FLAGGED</span>}>
          <AiByCheck ai={s.ai} />
        </Panel>
      </div>

      <div className="grid gap-4 lg:grid-cols-[.6fr_1.4fr]">
        <Panel title="Why audits failed">
          {s.errors.length === 0 ? (
            <p className="text-sm text-muted">No failed audits in this range.</p>
          ) : (
            <ul className="text-sm">
              {s.errors.map((e) => (
                <li key={e.code} className="flex justify-between border-t border-white/[.06] py-2 first:border-0">
                  <span className="font-mono text-[13px]">{e.code}</span>
                  <span className="font-mono">{e.count}</span>
                </li>
              ))}
            </ul>
          )}
          <p className="mt-3 text-[12.5px] text-muted">Whole audits that failed. Steps that failed inside an audit that still finished are counted under “Where the time goes”.</p>
        </Panel>
        <Panel title="Latest audits" right={<span className="font-mono text-[11px] text-dim">ALL USERS</span>}>
          <Recent rows={s.recent} />
        </Panel>
      </div>
    </>
  );
}

function Panel({ title, right, children }: { title: string; right?: ReactNode; children: ReactNode }) {
  return (
    <section className="mt-4 min-w-0 rounded-[20px] border border-white/10 bg-[#0c0c0e] p-5 sm:p-6">
      <div className="mb-4 flex flex-wrap items-baseline justify-between gap-3">
        <h2 className="text-[17px] font-medium">{title}</h2>
        {right}
      </div>
      {children}
    </section>
  );
}

function Tile({ label, value, note, delta }: { label: string; value: string; note: string; delta?: { text: string; good: boolean } | null }) {
  return (
    <div className="rounded-[16px] border border-white/10 bg-[#0c0c0e] p-4">
      <dt className="font-mono text-[11px] uppercase tracking-[.06em] text-muted">{label}</dt>
      <dd className="mt-2 flex items-baseline gap-2">
        <span className="text-[26px] font-medium leading-none tracking-[-.02em]">{value}</span>
        {delta && <span className={`font-mono text-[12px] ${delta.good ? 'text-pass' : 'text-warn'}`}>{delta.text}</span>}
      </dd>
      <dd className="mt-2 text-[12.5px] text-muted">{note}</dd>
    </div>
  );
}

function Budget({ s }: { s: Stats }) {
  const { today_usd: today, limit_usd: limit } = s.budget;
  const share = limit ? Math.min(today / limit, 1) : null;
  const tone = share === null ? 'bg-link' : share >= 1 ? 'bg-fail' : share >= 0.8 ? 'bg-warn' : 'bg-pass';
  const last = s.days.slice(-14);
  const max = Math.max(...last.map((d) => d.ai_usd), 0.0001);
  return (
    <section className="rounded-[20px] border border-white/10 bg-[#0c0c0e] p-5 sm:p-6">
      <div className="flex items-baseline justify-between gap-3">
        <h2 className="text-[17px] font-medium">AI spend today</h2>
        <span className="font-mono text-[11px] text-dim">RESETS AT MIDNIGHT UTC</span>
      </div>
      <p className="mt-4 flex items-baseline gap-2">
        <span className="text-[30px] font-medium leading-none tracking-[-.02em]">{usd(today, 4)}</span>
        <span className="text-muted">{limit === null ? 'limit not reported yet' : `of ${usd(limit)} daily limit`}</span>
      </p>
      <div className="mt-4 h-2 overflow-hidden rounded-full bg-white/[.08]" role="img" aria-label={share === null ? 'Daily limit unknown' : `${Math.round(share * 100)}% of the daily AI limit used`}>
        <div className={`h-full rounded-full ${tone}`} style={{ width: `${Math.max((share ?? 0) * 100, today > 0 ? 1.5 : 0)}%` }} />
      </div>
      <p className="mt-2.5 text-[12.5px] text-muted">
        {share === null ? 'The worker reports its limit once it is running the new version.' : share >= 1 ? 'Limit reached: AI checks are paused until midnight UTC; rule checks still run.' : `${Math.round(share * 100)}% used. At the limit, AI checks pause and rule checks still run.`}
      </p>
      <div className="mt-5" aria-label="AI spend, last 14 days">
        <div className="flex h-[44px] items-end gap-[3px]">
          {last.map((d) => (
            <span key={d.day} title={`${fmtDay(d.day)}: ${usd(d.ai_usd, 4)}`} className={`flex-1 rounded-t-[2px] ${d.ai_usd > 0 ? 'bg-link/70' : 'bg-white/[.08]'}`} style={{ height: `${d.ai_usd > 0 ? Math.max((d.ai_usd / max) * 100, 6) : 4}%` }} />
          ))}
        </div>
        <div className="mt-1.5 flex justify-between font-mono text-[11px] text-dim">
          <span>{fmtDay(last[0]?.day ?? '')}</span>
          <span>last 14 days</span>
          <span>today</span>
        </div>
      </div>
    </section>
  );
}

function Health({ s }: { s: Stats }) {
  const w = s.workers[0] ?? null;
  const ago = w ? (Date.now() - new Date(w.last_seen_at).getTime()) / 1000 : null;
  const online = ago !== null && ago < WORKER_OFFLINE_S;
  const q = s.queue;
  const waitingLong = q.oldest_wait_s !== null && q.oldest_wait_s > 120;
  return (
    <section className="rounded-[20px] border border-white/10 bg-[#0c0c0e] p-5 sm:p-6">
      <div className="flex items-baseline justify-between gap-3">
        <h2 className="text-[17px] font-medium">Worker and queue</h2>
        <span className={`inline-flex items-center gap-2 rounded-full px-2.5 py-1 text-[12px] ${w === null ? 'bg-white/[.06] text-muted' : online ? 'bg-pass/[.12] text-pass' : 'bg-fail/[.14] text-fail'}`}>
          <span aria-hidden="true" className={`h-1.5 w-1.5 rounded-full ${w === null ? 'bg-dim' : online ? 'bg-pass' : 'bg-fail'}`} />
          {w === null ? 'Not reported yet' : online ? 'Online' : 'Offline'}
        </span>
      </div>
      <dl className="mt-4 grid grid-cols-2 gap-x-6 gap-y-4 text-sm sm:grid-cols-4">
        <Fact label="Last seen" value={ago === null ? '—' : ago < 90 ? `${Math.round(ago)} s ago` : `${Math.round(ago / 60)} min ago`} />
        <Fact label="Waiting" value={String(q.waiting)} warn={waitingLong} />
        <Fact label="Running" value={`${q.running}${w?.concurrency ? ` of ${w.concurrency}` : ''}`} />
        <Fact label="Stuck" value={String(q.stale)} warn={q.stale > 0} />
      </dl>
      <p className="mt-4 text-[12.5px] text-muted">
        {q.stale > 0
          ? `${q.stale} running ${q.stale === 1 ? 'job has' : 'jobs have'} stopped sending heartbeats for over 2 minutes; the worker puts them back in the queue.`
          : waitingLong
            ? `The oldest audit has been waiting ${Math.round(q.oldest_wait_s! / 60)} min. Check the worker on Railway.`
            : q.waiting + q.running === 0
              ? 'Queue empty. Nothing waiting, nothing stuck.'
              : `Oldest waiting ${q.oldest_wait_s === null ? '—' : `${Math.round(q.oldest_wait_s)} s`}.`}
        {w?.version ? ` Worker ${w.version}.` : ''}
      </p>
    </section>
  );
}

function Fact({ label, value, warn }: { label: string; value: string; warn?: boolean }) {
  return (
    <div>
      <dt className="font-mono text-[11px] uppercase tracking-[.06em] text-dim">{label}</dt>
      <dd className={`mt-1.5 text-[20px] font-medium tracking-[-.02em] ${warn ? 'text-warn' : ''}`}>{value}</dd>
    </div>
  );
}

function Steps({ steps }: { steps: Stats['steps'] }) {
  const order = StepName.options;
  const rows = [...steps].sort((a, b) => order.indexOf(a.step as StepName) - order.indexOf(b.step as StepName));
  const max = Math.max(1, ...rows.map((r) => r.p95_ms ?? r.avg_ms ?? 0));
  return (
    <ul className="flex flex-col gap-3.5">
      {rows.map((r) => (
        <li key={r.step} className="grid grid-cols-[minmax(0,1fr)_auto] gap-x-4 gap-y-1.5">
          <span className="truncate text-[13.5px]">{STEP_LABELS[r.step as StepName] ?? r.step}</span>
          <span className="text-right font-mono text-[12.5px] text-muted">
            {secs(r.avg_ms)} <span className="text-dim">· p95 {secs(r.p95_ms)}</span>
          </span>
          <div className="relative col-span-2 h-2 rounded-full bg-white/[.06]">
            <div className="h-full rounded-full bg-link/80" style={{ width: `${((r.avg_ms ?? 0) / max) * 100}%` }} />
            {r.p95_ms !== null && <span aria-hidden="true" className="absolute -top-[3px] h-[14px] w-[2px] rounded bg-white/70" style={{ left: `calc(${(r.p95_ms / max) * 100}% - 1px)` }} />}
          </div>
          <span className="col-span-2 text-[12px] text-muted">
            {r.runs} runs
            {r.failed > 0 && (
              <>
                {' · '}
                <span className="text-fail">
                  {r.failed} failed ({Math.round((r.failed / Math.max(r.runs, 1)) * 100)}%)
                </span>
                {r.top_error && <span className="font-mono text-[11.5px]"> {r.top_error}</span>}
              </>
            )}
            {r.retried > 0 && <> · {r.retried} retried</>}
          </span>
        </li>
      ))}
    </ul>
  );
}

function AiByCheck({ ai }: { ai: Stats['ai'] }) {
  return (
    <>
      <ul className="flex flex-col">
        {ai.by_check.map((c) => {
          const share = c.answers ? c.unsure / c.answers : 0;
          return (
            <li key={c.check_id} className="grid grid-cols-[minmax(0,1fr)_88px_44px] items-center gap-3 border-t border-white/[.06] py-2 first:border-0">
              <span className="truncate text-[13.5px]">{checkName(c.check_id)}</span>
              <span className="flex items-center gap-2" title={`${c.unsure} of ${c.answers} unsure`}>
                <span className="h-1.5 flex-1 overflow-hidden rounded-full bg-white/[.06]">
                  <span className={`block h-full rounded-full ${share >= 0.5 ? 'bg-warn' : 'bg-white/40'}`} style={{ width: `${share * 100}%` }} />
                </span>
                <span className="w-8 text-right font-mono text-[12px] text-muted">{Math.round(share * 100)}%</span>
              </span>
              <span className={`text-right font-mono text-[12px] ${c.flags ? 'text-fail' : 'text-dim'}`}>{c.flags}</span>
            </li>
          );
        })}
      </ul>
      <p className="mt-3 text-[12.5px] text-muted">Unsure = the answer was below {Math.round(CONFIDENCE_THRESHOLD * 100)}% confidence. Checks that didn’t apply (no contact form, for example) aren’t counted. Flags are answers users marked as wrong.</p>
    </>
  );
}

function Recent({ rows }: { rows: Stats['recent'] }) {
  return (
    <div className="-mx-1 overflow-x-auto">
      <table className="w-full min-w-[520px] text-[13.5px]">
        <thead>
          <tr className="text-left font-mono text-[11px] uppercase tracking-[.06em] text-dim">
            <th className="px-1 pb-2 font-normal">Site</th>
            <th className="px-1 pb-2 font-normal">Status</th>
            <th className="px-1 pb-2 text-right font-normal">Score</th>
            <th className="px-1 pb-2 text-right font-normal">Took</th>
            <th className="px-1 pb-2 text-right font-normal">When</th>
          </tr>
        </thead>
        <tbody>
          {rows.map((r) => (
            <tr key={r.id} className="border-t border-white/[.06]">
              <td className="max-w-[220px] truncate px-1 py-2">
                <Link to={`/audits/${r.id}`} className="hover:text-link">
                  {siteLabel(r.input_url)}
                </Link>
              </td>
              <td className="px-1 py-2">
                <span className={STATUS_TONE[r.status] ?? 'text-muted'}>{r.status}</span>
                {r.error_code && r.status === 'failed' && <span className="ml-1.5 font-mono text-[11.5px] text-dim">{r.error_code}</span>}
              </td>
              <td className="px-1 py-2 text-right font-mono">{r.score === null ? '—' : Math.round(r.score)}</td>
              <td className="px-1 py-2 text-right font-mono text-muted">{secs(r.duration_ms)}</td>
              <td className="whitespace-nowrap px-1 py-2 text-right text-muted">{fmtWhen(r.created_at)}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

const STATUS_TONE: Record<string, string> = { complete: 'text-pass', partial: 'text-warn', failed: 'text-fail', cancelled: 'text-muted', running: 'text-link', queued: 'text-link' };

function Legend() {
  return (
    <p className="flex gap-4 text-[12.5px] text-muted">
      <Key c="bg-pass" label="Finished" />
      <Key c="bg-fail" label="Failed" />
      <Key c="bg-white/30" label="Cancelled" />
    </p>
  );
}

function Key({ c, label }: { c: string; label: string }) {
  return (
    <span className="inline-flex items-center gap-1.5">
      <span aria-hidden="true" className={`h-2.5 w-2.5 rounded-sm ${c}`} />
      {label}
    </span>
  );
}

function PerDay({ days }: { days: Stats['days'] }) {
  const max = Math.max(1, ...days.map((d) => d.total));
  return (
    <div>
      <ol className="flex h-[170px] items-end gap-[3px]" aria-label="Audits per day">
        {days.map((d) => (
          <li key={d.day} className="group relative flex h-full min-w-0 flex-1 flex-col justify-end" aria-label={`${fmtDay(d.day)}: ${d.total} audits, ${d.finished} finished, ${d.failed} failed, ${d.cancelled} cancelled`}>
            {d.total === 0 ? (
              <span className="h-px bg-white/10" />
            ) : (
              <span className="flex flex-col-reverse overflow-hidden rounded-t-[3px]" style={{ height: `${(d.total / max) * 100}%` }}>
                <span className="bg-pass" style={{ flexGrow: d.finished }} />
                <span className="bg-fail" style={{ flexGrow: d.failed }} />
                <span className="bg-white/30" style={{ flexGrow: d.cancelled }} />
                <span className="bg-white/10" style={{ flexGrow: d.total - d.finished - d.failed - d.cancelled }} />
              </span>
            )}
            <span className="pointer-events-none absolute -top-7 left-1/2 hidden -translate-x-1/2 whitespace-nowrap rounded bg-white px-1.5 py-0.5 font-mono text-[11px] text-black group-hover:block">
              {fmtDay(d.day)} · {d.total}
            </span>
          </li>
        ))}
      </ol>
      <div className="mt-2 flex justify-between font-mono text-[11px] text-dim">
        <span>{fmtDay(days[0]?.day ?? '')}</span>
        <span>max {max} a day</span>
        <span>{fmtDay(days[days.length - 1]?.day ?? '')}</span>
      </div>
    </div>
  );
}

function pct(now: number, before: number): { text: string; good: boolean } {
  if (before === 0) return { text: now === 0 ? '±0' : 'new', good: true };
  const d = (now - before) / before;
  return { text: `${d >= 0 ? '▲' : '▼'} ${Math.abs(Math.round(d * 100))}%`, good: d >= 0 };
}
const pts = (d: number) => `${d >= 0 ? '▲' : '▼'} ${Math.abs(Math.round(d * 100))}`;
const secs = (ms: number | null) => (ms === null ? '—' : ms < 1000 ? `${Math.round(ms)} ms` : `${(ms / 1000).toFixed(1)} s`);
const usd = (v: number, dp?: number) => `$${v.toFixed(dp ?? (v < 1 ? 3 : 2))}`;
function fmtDay(d: string) {
  if (!d) return '';
  return new Date(`${d.slice(0, 10)}T00:00:00Z`).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', timeZone: 'UTC' });
}
function fmtWhen(iso: string) {
  return new Date(iso).toLocaleString('en-GB', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' });
}
