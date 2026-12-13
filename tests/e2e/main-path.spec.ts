/**
 * The main path on the deployed site, with a fresh throwaway user:
 * sign in → audit the fixture site → running steps → report → PDF →
 * robots-blocked error → delete the account (which also cleans up).
 *
 * Costs: one real audit (a few cents of AI), one robots-blocked audit (no AI),
 * and 2 of the 10 audits allowed per network per day.
 */
import { createClient, type Session } from '@supabase/supabase-js';
import { expect, test, type Page } from '@playwright/test';

const SUPABASE_URL = process.env['SUPABASE_URL'] ?? 'https://zxogxazkzumsxpwwqlfx.supabase.co';
// Public key: it is in the web app's bundle anyway.
const ANON_KEY = process.env['SUPABASE_ANON_KEY'] ?? 'sb_publishable_qbh6D4n-nK_biS1p5ahKzw_3iFOC-zl';
const SERVICE_KEY = process.env['SUPABASE_SERVICE_ROLE_KEY'];
const PROJECT_REF = new URL(SUPABASE_URL).hostname.split('.')[0];

const admin = SERVICE_KEY ? createClient(SUPABASE_URL, SERVICE_KEY, { auth: { persistSession: false, autoRefreshToken: false } }) : null;
const runId = Date.now().toString(36);
const email = `gabriel.camoes.martinez+e2e-${runId}@gmail.com`;
let userId: string | null = null;
let session: Session;

test.describe.configure({ mode: 'serial' });

test.beforeAll(async () => {
  if (!admin) throw new Error('Set SUPABASE_SERVICE_ROLE_KEY to run the E2E suite (see tests/e2e/README.md).');
  // A confirmed user with no email sent, then a real one-time code for it.
  const created = await admin.auth.admin.createUser({ email, email_confirm: true });
  if (created.error) throw created.error;
  userId = created.data.user.id;
  const link = await admin.auth.admin.generateLink({ type: 'magiclink', email });
  if (link.error) throw link.error;
  const anon = createClient(SUPABASE_URL, ANON_KEY, { auth: { persistSession: false, autoRefreshToken: false } });
  const verified = await anon.auth.verifyOtp({ email, token: link.data.properties.email_otp, type: 'email' });
  if (verified.error || !verified.data.session) throw verified.error ?? new Error('No session from verifyOtp');
  session = verified.data.session;
});

test.afterAll(async () => {
  // Normally the last test deleted the account through the app; this only catches a failed run.
  if (!admin || !userId) return;
  const { data } = await admin.auth.admin.getUserById(userId);
  if (data.user) {
    const files = await admin.storage.from('audit-artifacts').list(userId);
    for (const folder of files.data ?? []) {
      const inner = await admin.storage.from('audit-artifacts').list(`${userId}/${folder.name}`);
      const paths = (inner.data ?? []).map((f) => `${userId}/${folder.name}/${f.name}`);
      if (paths.length) await admin.storage.from('audit-artifacts').remove(paths);
    }
    await admin.auth.admin.deleteUser(userId);
  }
});

/** Signed in as the test user: the app reads the session Supabase keeps in localStorage. */
async function signIn(page: Page) {
  await page.addInitScript(([key, value]) => localStorage.setItem(key, value), [`sb-${PROJECT_REF}-auth-token`, JSON.stringify(session)] as const);
}

async function startAudit(page: Page, url: string) {
  await page.goto('/audits');
  await page.getByLabel('Website address').fill(url);
  await page.getByRole('button', { name: 'Run audit' }).click();
}

test('signed in, a new user sees the empty audits page and their quota', async ({ page }) => {
  await signIn(page);
  await page.goto('/audits');
  await expect(page.getByRole('heading', { name: 'Where is this site losing enquiries?' })).toBeVisible();
  await page.getByRole('button', { name: 'Account menu' }).click();
  await expect(page.getByText(email)).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(page.getByText('No audits yet.')).toBeVisible();
  await expect(page.getByLabel('3 of 3 audits left today')).toBeVisible();
  // Before the first audit, the hero shows the labelled example.
  await expect(page.getByText('Example · a real audit').filter({ visible: true })).toBeVisible();
});

test('audit the fixture site: running steps, report, PDF', async ({ page, baseURL }) => {
  await signIn(page);
  await startAudit(page, `${baseURL}/e2e/fixture.html?run=${runId}`);

  // The running screen, with its steps moving.
  await expect(page).toHaveURL(/\/audits\/[0-9a-f-]{36}\/running$/);
  await expect(page.locator('[data-step="fetch"]')).toBeVisible();
  await expect(page.locator('[data-step="fetch"][data-status="done"]')).toBeVisible({ timeout: 90_000 });

  // It moves to the report when the audit finishes.
  await expect(page).toHaveURL(/\/audits\/[0-9a-f-]{36}$/, { timeout: 180_000 });
  await expect(page.getByRole('heading', { name: 'In plain English' })).toBeVisible();
  // The overall score is a real number (the report labels it for screen readers).
  await expect(page.getByLabel(/^Overall score \d{1,3} out of 100$/)).toBeVisible();

  // Export PDF opens the stored report.pdf.
  const exportButton = page.getByRole('button', { name: 'Export PDF' }).first();
  await expect(exportButton).toBeVisible();
  // The button opens the signed report.pdf URL in a new tab. Headless Chrome may
  // download a PDF instead of showing it, so watch for the request itself.
  const pdfRequest = page.context().waitForEvent('request', {
    // The signed GET (…/report.pdf?token=…), not the POST that asks Supabase to sign it.
    predicate: (r) => r.method() === 'GET' && /\/report\.pdf\?token=/.test(r.url()),
    timeout: 30_000,
  });
  await exportButton.click();
  const pdfUrl = (await pdfRequest).url();
  const res = await page.request.get(pdfUrl);
  expect(res.status()).toBe(200);
  expect((await res.body()).subarray(0, 4).toString()).toBe('%PDF');
});

test('a robots-blocked site fails with the plain-language reason', async ({ page, baseURL }) => {
  await signIn(page);
  await startAudit(page, `${baseURL}/robots-test?run=${runId}`);
  await expect(page).toHaveURL(/\/audits\/[0-9a-f-]{36}$/, { timeout: 120_000 });
  await expect(page.getByText("This site asks crawlers not to visit, so we can't audit it.").first()).toBeVisible();
});

test('delete the account from the Account page', async ({ page }) => {
  await signIn(page);
  await page.goto('/audits');
  await page.getByRole('link', { name: 'Account' }).click();
  await page.getByRole('button', { name: 'Delete account…' }).click();
  await page.getByLabel('Type DELETE to confirm').fill('DELETE');
  await page.getByRole('button', { name: 'Delete my account' }).click();
  await expect(page).toHaveURL(/\/account-deleted$/);
  await expect(page.getByRole('heading', { name: 'Your account is deleted' })).toBeVisible();
  const { data } = await admin!.auth.admin.getUserById(userId!);
  expect(data.user).toBeNull();
});
