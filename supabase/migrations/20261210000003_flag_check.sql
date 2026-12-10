-- Stage 3: a user flags a check result on one of their own audits (feeds the eval set).
-- Called only by the flag-check Edge Function (service role) with the caller's user id.
create or replace function public.flag_check(p_check uuid, p_user uuid, p_note text default null, p_remove boolean default false)
returns text
language plpgsql security definer set search_path = public as $$
begin
  if not exists (
    select 1 from public.check_results c join public.audits a on a.id = c.audit_id
    where c.id = p_check and a.user_id = p_user
  ) then
    return 'not_found';
  end if;
  if p_remove then
    delete from public.flags where check_result_id = p_check and user_id = p_user;
    return 'removed';
  end if;
  insert into public.flags (check_result_id, user_id, note)
    values (p_check, p_user, nullif(btrim(p_note), ''))
    on conflict (check_result_id, user_id) do update set note = excluded.note, created_at = now();
  return 'flagged';
end $$;

revoke execute on function public.flag_check(uuid, uuid, text, boolean) from public, anon, authenticated;
grant execute on function public.flag_check(uuid, uuid, text, boolean) to service_role;
