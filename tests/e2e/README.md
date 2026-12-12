# End-to-end tests

Runs the main path against the deployed site with a throwaway user, then deletes it.

Needs the Supabase service role key (Railway → @second-look/worker → Variables →
`SUPABASE_SERVICE_ROLE_KEY`). Enter it without it showing or being saved:

    read -s "SUPABASE_SERVICE_ROLE_KEY?Paste service role key: " && export SUPABASE_SERVICE_ROLE_KEY

First time only: `npx pnpm@9.15.9 exec playwright install chromium`

Run: `npx pnpm@9.15.9 test:e2e`

Each run uses one real audit (a few cents of AI) and 2 of the 10 audits allowed
per network per day. Set `E2E_BASE_URL` to test another deployment.
