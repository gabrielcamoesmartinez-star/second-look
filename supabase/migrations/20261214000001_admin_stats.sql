-- Private /admin/stats: only accounts listed in app_admins can read it.
-- Rows are added by hand with the service role (not in a migration, so test databases start empty).
create table public.app_admins (
  user_id uuid primary key references auth.users (id) on delete cascade,
  added_at timestamptz not null default now()
);
alter table public.app_admins enable row level security;
revoke all on public.app_admins from anon, authenticated;

-- Audits per day, success rate, p50/p95 duration and AI spend over the last p_days days (UTC).
-- "Finished" = complete or partial. Cancelled audits are counted but left out of the success rate.
create function public.admin_stats(p_days integer default 30) returns jsonb
language plpgsql stable security definer set search_path = public as $$
declare
  since date := (now() at time zone 'utc')::date - greatest(least(p_days, 365), 1) + 1;
  out jsonb;
begin
  if not exists (select 1 from app_admins where user_id = auth.uid()) then
    raise exception 'forbidden' using errcode = '42501';
  end if;

  with a as (
    select * from audits where (created_at at time zone 'utc')::date >= since
  ),
  days as (
    select d::date as day from generate_series(since, (now() at time zone 'utc')::date, interval '1 day') d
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
    'errors', (select coalesce(jsonb_agg(jsonb_build_object('code', error_code, 'count', n) order by n desc), '[]')
               from (select coalesce(error_code, 'unknown') as error_code, count(*) as n from a where status = 'failed' group by 1) e)
  ) into out;
  return out;
end $$;

revoke all on function public.admin_stats(integer) from public, anon;
grant execute on function public.admin_stats(integer) to authenticated;
