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
        await page.emulateMedia({ media: 'print' });
        // Margins set here as well: Chromium doesn't reliably apply @page margins when printing.
        return await page.pdf({ format: 'A4', printBackground: true, margin: { top: '18mm', bottom: '16mm', left: '20mm', right: '20mm' } });
      } finally {
        signal?.removeEventListener('abort', abort);
        await context.close().catch(() => undefined);
      }
    },
  };
}
