-- Stage 4 Home: one row per audited site for the signed-in user, computed over
-- ALL their audits (the page used to group only the latest 50 runs).
-- security invoker: RLS on audits limits it to the caller's own rows.
create or replace function public.list_sites()
returns table (
  site text,
  runs int,
  latest_id uuid,
  latest_status public.audit_status,
  latest_at timestamptz,
  input_url text,
  finished_id uuid,
  finished_score numeric,
  finished_at timestamptz,
  screenshot_path text,
  scores numeric[]
)
language sql stable security invoker set search_path = '' as $$
  with a as (
    select x.*,
      lower(regexp_replace(regexp_replace(regexp_replace(x.input_url, '^https?://', '', 'i'), '^www\.', '', 'i'), '/+$', '')) as site_key,
      x.status in ('complete', 'partial') and x.score is not null as finished
    from public.audits x
    where x.user_id = auth.uid()
  )
  select
    site_key,
    count(*)::int,
    (array_agg(id order by created_at desc))[1],
    (array_agg(status order by created_at desc))[1],
    max(created_at),
    (array_agg(input_url order by created_at desc))[1],
    (array_agg(id order by created_at desc) filter (where finished))[1],
    (array_agg(score order by created_at desc) filter (where finished))[1],
    max(created_at) filter (where finished),
    (array_agg(screenshot_path order by created_at desc) filter (where finished and screenshot_path is not null))[1],
    coalesce(array_agg(score order by created_at) filter (where finished), '{}')
  from a
  group by site_key
  order by max(created_at) desc;
$$;

revoke execute on function public.list_sites() from public, anon;
grant execute on function public.list_sites() to authenticated, service_role;

-- Audits kept past the retention window (the labelled example new users see).
alter table public.audits add column if not exists pinned boolean not null default false;
