-- Stage 3: the owner creates (or gets) the share token for a finished audit.
-- 64 hex characters from two random UUIDs (244 random bits); get_shared_report needs ≥ 32.
create or replace function public.create_share_token(p_audit uuid) returns text
language plpgsql security definer set search_path = public as $$
declare v_token text; v_status public.audit_status;
begin
  select share_token, status into v_token, v_status from public.audits
    where id = p_audit and user_id = auth.uid() for update;
  if not found then raise exception 'not_found'; end if;
  if v_status not in ('complete', 'partial') then raise exception 'not_finished'; end if;
  if v_token is null then
    v_token := replace(gen_random_uuid()::text, '-', '') || replace(gen_random_uuid()::text, '-', '');
    update public.audits set share_token = v_token where id = p_audit;
  end if;
  return v_token;
end $$;

revoke execute on function public.create_share_token(uuid) from public, anon;
grant execute on function public.create_share_token(uuid) to authenticated;
