/**
 * Renders the web app's /audits/:id/print page to an A4 PDF.
 * Uses its own browser (no dead proxy): it only ever opens our own site.
 */
import type { Browser } from 'playwright';

export interface PdfRenderer {
  render(auditId: string, printToken: string, signal?: AbortSignal): Promise<Buffer>;
}

export function createPdfRenderer(opts: { getBrowser: () => Promise<Browser>; siteUrl: string; timeoutMs?: number }): PdfRenderer {
  const base = opts.siteUrl.replace(/\/$/, '');
  const timeout = opts.timeoutMs ?? 20_000;
  return {
    async render(auditId, printToken, signal) {
      const browser = await opts.getBrowser();
      const context = await browser.newContext({ viewport: { width: 643, height: 1000 }, javaScriptEnabled: true });
      const abort = () => void context.close().catch(() => undefined);
      signal?.addEventListener('abort', abort, { once: true });
      try {
        const page = await context.newPage();
        await page.goto(`${base}/audits/${encodeURIComponent(auditId)}/print?t=${encodeURIComponent(printToken)}`, { waitUntil: 'domcontentloaded', timeout });
        const el = await page.waitForSelector('[data-print-ready], [data-print-error]', { timeout });
        if ((await el.getAttribute('data-print-error')) !== null) throw new Error('The print page could not load the report.');
        await page.evaluate(() => document.fonts.ready.then(() => undefined));
        const site = escapeHtml((await el.getAttribute('data-site')) ?? '');
        await page.emulateMedia({ media: 'print' });
        // Margins set here as well (matching the page's @page rule): Chromium doesn't reliably apply @page margins.
        return await page.pdf({
          format: 'A4',
          printBackground: true,
          margin: { top: '15mm', bottom: '14mm', left: '16mm', right: '16mm' },
          displayHeaderFooter: true,
          headerTemplate: '<span></span>',
          footerTemplate: `<div style="width:100%;padding:0 16mm;font:7.5pt -apple-system,Helvetica,Arial,sans-serif;color:#6B7079;display:flex;justify-content:space-between"><span>${site}${site ? ' · ' : ''}Second Look report</span><span>Page <span class="pageNumber"></span> of <span class="totalPages"></span></span></div>`,
        });
      } finally {
        signal?.removeEventListener('abort', abort);
        await context.close().catch(() => undefined);
      }
    },
  };
}

function escapeHtml(s: string): string {
  return s.replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c] ?? c);
}
