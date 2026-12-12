-- Stage 3: the worker renders /audits/:id/print to a PDF. That page has no
-- signed-in user, so the worker sets a short-lived print token first and the
-- page reads the report with it. Tokens last 5 minutes and are cleared after use.
alter table public.audits
  add column if not exists print_token text,
  add column if not exists print_token_expires_at timestamptz;

create or replace function public.get_print_report(p_audit uuid, p_token text) returns jsonb
language sql stable security definer set search_path = public as $$
  select jsonb_build_object(
    'audit', to_jsonb(a) - 'user_id' - 'share_token' - 'html_path' - 'screenshot_path' - 'pdf_path'
      - 'print_token' - 'print_token_expires_at' - 'ai_input_tokens' - 'ai_output_tokens' - 'ai_cost_usd',
    'steps', coalesce((select jsonb_agg(to_jsonb(s)) from public.audit_steps s where s.audit_id = a.id), '[]'::jsonb),
    'checks', coalesce((select jsonb_agg(to_jsonb(c)) from public.check_results c where c.audit_id = a.id), '[]'::jsonb),
    'fixes', coalesce((select jsonb_agg(to_jsonb(f) order by f.rank) from public.fixes f where f.audit_id = a.id), '[]'::jsonb)
  )
  from public.audits a
  where a.id = p_audit and p_token is not null and char_length(p_token) >= 32
    and a.print_token = p_token and a.print_token_expires_at > now();
$$;

-- Share links must not leak the print token either.
create or replace function public.get_shared_report(p_token text) returns jsonb
language sql stable security definer set search_path = public as $$
  select jsonb_build_object(
    'audit', to_jsonb(a) - 'user_id' - 'share_token' - 'html_path' - 'print_token' - 'print_token_expires_at'
      - 'ai_input_tokens' - 'ai_output_tokens' - 'ai_cost_usd',
    'steps', coalesce((select jsonb_agg(to_jsonb(s)) from public.audit_steps s where s.audit_id = a.id), '[]'::jsonb),
    'checks', coalesce((select jsonb_agg(to_jsonb(c)) from public.check_results c where c.audit_id = a.id), '[]'::jsonb),
    'fixes', coalesce((select jsonb_agg(to_jsonb(f) order by f.rank) from public.fixes f where f.audit_id = a.id), '[]'::jsonb)
  )
  from public.audits a
  where p_token is not null and char_length(p_token) >= 32 and a.share_token = p_token;
$$;

revoke execute on function public.get_print_report(uuid, text) from public;
grant execute on function public.get_print_report(uuid, text) to anon, authenticated, service_role;
