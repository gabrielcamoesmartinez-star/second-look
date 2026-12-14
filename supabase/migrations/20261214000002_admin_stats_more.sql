-- /admin/stats, second version: previous-period comparison, per-step timing, AI answer quality,
-- today's AI spend against the worker's limit, queue and worker health, and the latest audits.

-- The worker reports in here once a minute (service role only), so the page can show whether
-- it is alive and what daily AI limit it is enforcing.
create table public.worker_status (
  worker_id text primary key,
  last_seen_at timestamptz not null default now(),
  daily_ai_budget_usd numeric(10, 4),
  concurrency integer,
  version text
);
alter table public.worker_status enable row level security;
revoke all on public.worker_status from anon, authenticated;

create or replace function public.admin_stats(p_days integer default 30) returns jsonb
language plpgsql stable security definer set search_path = public as $$
declare
  span integer := greatest(least(p_days, 365), 1);
  today date := (now() at time zone 'utc')::date;
  since date := today - span + 1;
  prev_since date := since - span;
  out jsonb;
begin
  if not exists (select 1 from app_admins where user_id = auth.uid()) then
    raise exception 'forbidden' using errcode = '42501';
  end if;

  with a as (
    select * from audits where (created_at at time zone 'utc')::date >= since
  ),
  p as (
    select * from audits where (created_at at time zone 'utc')::date >= prev_since and (created_at at time zone 'utc')::date < since
  ),
  days as (
    select d::date as day from generate_series(since, today, interval '1 day') d
  ),
  per_day as (
    select days.day,
      count(a.id) as total,
      count(a.id) filter (where a.status in ('complete', 'partial')) as finished,
      count(a.id) filter (where a.status = 'failed') as failed,
      count(a.id) filter (where a.status = 'cancelled') as cancelled,
      coalesce((select total_usd from ai_spend s where s.day = days.day), 0) as ai_usd
    from days left join a on (a.created_at at time zone 'utc')::date = days.day
    group by days.day
  ),
  st as (
    select s.step::text as step, s.status::text as status, s.attempt, s.error_code,
      extract(epoch from (s.finished_at - s.started_at)) * 1000 as ms
    from audit_steps s join a on a.id = s.audit_id
  ),
  cr as (
    select c.* from check_results c join a on a.id = c.audit_id
  ),
  fl as (
    select f.*, c.check_id from flags f join check_results c on c.id = f.check_result_id
    where (f.created_at at time zone 'utc')::date >= since
  )
  select jsonb_build_object(
    'since', since,
    'days', (select coalesce(jsonb_agg(to_jsonb(per_day) order by day), '[]') from per_day),
    'totals', jsonb_build_object(
      'audits', (select count(*) from a),
      'finished', (select count(*) from a where status in ('complete', 'partial')),
      'failed', (select count(*) from a where status = 'failed'),
      'cancelled', (select count(*) from a where status = 'cancelled'),
      'in_progress', (select count(*) from a where status in ('queued', 'running')),
      'p50_ms', (select percentile_cont(0.5) within group (order by duration_ms) from a where status in ('complete', 'partial') and duration_ms is not null),
      'p95_ms', (select percentile_cont(0.95) within group (order by duration_ms) from a where status in ('complete', 'partial') and duration_ms is not null),
      'ai_usd', (select coalesce(sum(ai_usd), 0) from per_day),
      'users', (select count(distinct user_id) from a)
    ),
    'prev', jsonb_build_object(
      'audits', (select count(*) from p),
      'finished', (select count(*) from p where status in ('complete', 'partial')),
      'failed', (select count(*) from p where status = 'failed'),
      'p50_ms', (select percentile_cont(0.5) within group (order by duration_ms) from p where status in ('complete', 'partial') and duration_ms is not null),
      'ai_usd', (select coalesce(sum(total_usd), 0) from ai_spend where day >= prev_since and day < since)
    ),
    'errors', (select coalesce(jsonb_agg(jsonb_build_object('code', error_code, 'count', n) order by n desc), '[]')
               from (select coalesce(error_code, 'unknown') as error_code, count(*) as n from a where status = 'failed' group by 1) e),
    'steps', (select coalesce(jsonb_agg(x order by x->>'step'), '[]') from (
      select jsonb_build_object(
        'step', step,
        'runs', count(*) filter (where status in ('done', 'failed')),
        'avg_ms', avg(ms) filter (where status = 'done'),
        'p95_ms', percentile_cont(0.95) within group (order by ms) filter (where status = 'done'),
        'failed', count(*) filter (where status = 'failed'),
        'retried', count(*) filter (where attempt > 1),
        'top_error', (select error_code from st s2 where s2.step = st.step and s2.error_code is not null group by error_code order by count(*) desc limit 1)
      ) as x from st group by step) q),
    'ai', jsonb_build_object(
      'answers', (select count(*) from cr),
      'unsure', (select count(*) from cr where result = 'unsure' or confidence < 0.7),
      'by_check', (select coalesce(jsonb_agg(jsonb_build_object('check_id', check_id, 'answers', n, 'unsure', u, 'flags', fcount) order by u desc, check_id), '[]') from (
        select c.check_id, count(*) as n,
          count(*) filter (where c.result = 'unsure' or c.confidence < 0.7) as u,
          (select count(*) from fl where fl.check_id = c.check_id) as fcount
        from cr c group by c.check_id) b),
      'flags', (select count(*) from fl)
    ),
    'budget', jsonb_build_object(
      'today_usd', coalesce((select total_usd from ai_spend where day = today), 0),
      'limit_usd', (select daily_ai_budget_usd from worker_status order by last_seen_at desc limit 1)
    ),
    'queue', jsonb_build_object(
      'waiting', (select count(*) from jobs where locked_by is null),
      'running', (select count(*) from jobs where locked_by is not null),
      'oldest_wait_s', (select extract(epoch from now() - min(run_after)) from jobs where locked_by is null and run_after <= now()),
      'stale', (select count(*) from jobs where locked_by is not null and heartbeat_at < now() - interval '2 minutes')
    ),
    'workers', (select coalesce(jsonb_agg(jsonb_build_object('worker_id', worker_id, 'last_seen_at', last_seen_at, 'concurrency', concurrency, 'version', version) order by last_seen_at desc), '[]')
                from worker_status where last_seen_at > now() - interval '1 day'),
    'recent', (select coalesce(jsonb_agg(r order by r->>'created_at' desc), '[]') from (
      select jsonb_build_object('id', id, 'input_url', input_url, 'status', status, 'score', score, 'duration_ms', duration_ms,
        'error_code', error_code, 'created_at', created_at) as r
      from audits order by created_at desc limit 10) q)
  ) into out;
  return out;
end $$;

revoke all on function public.admin_stats(integer) from public, anon;
grant execute on function public.admin_stats(integer) to authenticated;
