-- A check can have nothing to judge on a page (e.g. no contact form). That is a certain answer,
-- not an unsure one. Postgres won't use a new enum value in the transaction that adds it, so the
-- backfill and the stats function are in the next migration.
alter type public.check_outcome add value if not exists 'not_applicable';
