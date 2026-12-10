-- Stage 3: cancel a queued or running audit.
-- Called only by the cancel-audit Edge Function (service role), which has
-- already checked the caller's JWT and passes their user id.
create or replace function public.cancel_audit(p_audit uuid, p_user uuid) returns text
language plpgsql security definer set search_path = public as $$
declare v_status public.audit_status;
begin
  select status into v_status from public.audits where id = p_audit and user_id = p_user for update;
  if not found then return 'not_found'; end if;
  if v_status not in ('queued', 'running') then return 'not_running'; end if;

  -- Steps first: the guard trigger below ignores step updates once the audit is cancelled.
  update public.audit_steps set status = 'skipped', detail = 'Cancelled.', finished_at = now()
    where audit_id = p_audit and status in ('queued', 'running', 'retrying');
  update public.audits set status = 'cancelled', error_code = 'cancelled',
    error_message = 'This audit was cancelled.', completed_at = now()
    where id = p_audit;
  -- Removing the job makes the worker's next heartbeat fail, which aborts the run.
  delete from public.jobs where audit_id = p_audit;
  return 'cancelled';
end $$;

-- A worker that is still finishing must not overwrite a cancellation.
create or replace function public.keep_cancelled() returns trigger
language plpgsql as $$
begin
  if old.status = 'cancelled' then
    new.status := 'cancelled';
    new.error_code := old.error_code;
    new.error_message := old.error_message;
    new.completed_at := old.completed_at;
  end if;
  return new;
end $$;
drop trigger if exists audits_keep_cancelled on public.audits;
create trigger audits_keep_cancelled before update on public.audits
  for each row execute function public.keep_cancelled();

create or replace function public.ignore_steps_of_cancelled() returns trigger
language plpgsql as $$
begin
  if exists (select 1 from public.audits where id = new.audit_id and status = 'cancelled') then
    return null;
  end if;
  return new;
end $$;
drop trigger if exists audit_steps_ignore_cancelled on public.audit_steps;
create trigger audit_steps_ignore_cancelled before update on public.audit_steps
  for each row execute function public.ignore_steps_of_cancelled();

revoke execute on function public.cancel_audit(uuid, uuid) from public, anon, authenticated;
grant execute on function public.cancel_audit(uuid, uuid) to service_role;
