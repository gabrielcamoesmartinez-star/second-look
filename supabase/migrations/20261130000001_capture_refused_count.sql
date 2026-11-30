-- How many of the site's own files its server refused (401/403/429/503) while the worker loaded it.
-- Shown on the report so blank images aren't mistaken for the real site. Null on older audits.
alter table public.audits add column if not exists capture_refused_count integer
  check (capture_refused_count is null or capture_refused_count >= 0);
