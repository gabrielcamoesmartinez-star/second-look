/** Statuses a server uses to turn a visitor away (auth wall, bot block, rate limit, overload). */
const REFUSAL_RE = /^HTTP (401|403|429|503)\b/;

function siteKey(raw: string): string | null {
  try {
    return new URL(raw).host.toLowerCase().replace(/^www\./, '');
  } catch {
    return null;
  }
}

/**
 * How many of the site's OWN files (same host, ignoring "www.") the server refused while we
 * loaded the page. Third-party failures (analytics, ads) are not counted: they don't change what
 * the screenshot shows.
 */
export function countSiteRefusals(failed: ReadonlyArray<{ url: string; reason: string }>, pageUrl: string): number {
  const site = siteKey(pageUrl);
  if (!site) return 0;
  return failed.filter((f) => REFUSAL_RE.test(f.reason) && siteKey(f.url) === site).length;
}

/** Note for the AI so it doesn't judge blank images that are a capture gap, not a design flaw. */
export function captureNoteForAi(refused: number): string | null {
  if (refused <= 0) return null;
  return `CAPTURE NOTE: The site's server refused ${refused} of its own files (images, scripts or styles) while we loaded it, so some images in the screenshot may be blank or broken. That is a limitation of this capture, not evidence about the design: do not cite blank or missing images as a problem.`;
}
