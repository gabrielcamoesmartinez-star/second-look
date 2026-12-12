import { errorCopy, type AuditRow, type CheckResultRow } from '@second-look/shared';
import { useEffect, useMemo, useRef, useState, type FormEvent, type ReactNode } from 'react';
import { Link, useNavigate } from 'react-router';
import { HeroVisual } from '../components/HeroVisual.tsx';
import { fmtWhen, runLink, Score, SiteCard, Trend } from '../components/SiteBits.tsx';
import { StatusBadge } from '../components/StatusBadge.tsx';
import { createAudit, getChecksAndFixes, getSharedReport, listAudits, signedArtifactUrls } from '../lib/api.ts';
import { EXAMPLE_SHARE_TOKEN } from '../lib/example.ts';
import { groupBySite, heroAudit, MIN_RUNS_FOR_TREND, pickHeroMarkers, siteLabel, type HeroMarker } from '../lib/home.ts';
import { useQuota } from '../lib/quota.tsx';
import { urlHint } from '../lib/urlHint.ts';

const CARDS_SHOWN = 3;

interface Hero {
  kind: 'last' | 'example';
  audit: Pick<AuditRow, 'id' | 'input_url' | 'score' | 'created_at'>;
  shot: string;
  markers: HeroMarker[];
  /** Where "Open report" goes. */
  href: string;
}

export function Audits() {
  const navigate = useNavigate();
  const { remaining, limit, refresh } = useQuota();
  const input = useRef<HTMLInputElement>(null);
  const [url, setUrl] = useState('');
  const [touched, setTouched] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [serverError, setServerError] = useState<string | null>(null);
  const [audits, setAudits] = useState<AuditRow[] | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [thumbs, setThumbs] = useState<Map<string, string>>(new Map());
  const [hero, setHero] = useState<Hero | null>(null);
  const [showAllSites, setShowAllSites] = useState(false);

  useEffect(() => {
    listAudits().then(setAudits, (e: Error) => setLoadError(e.message));
  }, []);

  const sites = useMemo(() => (audits ? groupBySite(audits) : []), [audits]);
  const last = useMemo(() => (audits ? heroAudit(audits) : null), [audits]);
  const heroSite = last ? sites.find((s) => s.key === siteLabel(last.input_url)) ?? null : null;
  const otherSites = sites.filter((s) => s !== heroSite);

  // Screenshots: one signed-URL request for every site's latest capture.
  useEffect(() => {
    if (!audits) return;
    const paths = groupBySite(audits)
      .map((s) => s.runs.find((r) => r.screenshot_path)?.screenshot_path)
      .filter((p): p is string => !!p);
    void signedArtifactUrls(paths).then(setThumbs);
  }, [audits]);

  // Hero: your newest finished audit, or (before your first one) the labelled example.
  useEffect(() => {
    if (!audits) return;
    let cancelled = false;
    async function load(): Promise<Hero | null> {
      if (last?.screenshot_path) {
        const [urls, { checks }] = await Promise.all([signedArtifactUrls([last.screenshot_path]), getChecksAndFixes(last.id)]);
        const shot = urls.get(last.screenshot_path);
        return shot ? { kind: 'last', audit: last, shot, markers: pickHeroMarkers(checks), href: `/audits/${last.id}` } : null;
      }
      if (audits!.length > 0) return null;
      const res = await getSharedReport(EXAMPLE_SHARE_TOKEN);
      if (!res.ok || !res.screenshotUrl) return null;
      const checks: CheckResultRow[] = res.report.checks;
      return { kind: 'example', audit: res.report.audit, shot: res.screenshotUrl, markers: pickHeroMarkers(checks), href: `/r/${EXAMPLE_SHARE_TOKEN}` };
    }
    load().then(
      (h) => !cancelled && setHero(h),
      () => !cancelled && setHero(null),
    );
    return () => {
      cancelled = true;
    };
  }, [audits, last]);

  const hint = urlHint(url);
  const invalid = touched && !hint.valid && url !== '';
  const outOfAudits = remaining === 0;

  async function onSubmit(e: FormEvent) {
    e.preventDefault();
    setTouched(true);
    if (!hint.valid) return;
    setSubmitting(true);
    setServerError(null);
    const res = await createAudit(url);
    setSubmitting(false);
    refresh();
    if (res.ok) navigate(res.cached ? `/audits/${res.auditId}?cached=1` : `/audits/${res.auditId}/running`);
    else setServerError(res.message);
  }

  function rerun(siteUrl: string) {
    setUrl(siteUrl.replace(/^https:\/\//i, '').replace(/\/$/, ''));
    setTouched(false);
    window.scrollTo({ top: 0, behavior: 'smooth' });
    input.current?.focus({ preventScroll: true });
  }

  const shownSites = showAllSites ? otherSites : otherSites.slice(0, CARDS_SHOWN);

  return (
    <main className="mx-auto max-w-[1280px] px-5 pb-16 sm:px-10 sm:pb-24">
      <section className="grid items-center gap-10 pt-3 sm:pt-7 xl:grid-cols-[1fr_600px]" aria-labelledby="new-audit">
        <div>
          <p className="eyebrow">New audit</p>
          <h1 id="new-audit" className="mt-[18px] max-w-[580px] text-[40px] font-medium leading-[1.02] tracking-[-.05em] sm:text-[58px]">
            Where is this site losing <span className="serif-i chrome-text text-[1.07em] tracking-[-.03em]">enquiries</span>?
          </h1>
          <p className="mt-3.5 max-w-[520px] text-[15.5px] leading-relaxed text-[#a8a8a8] sm:mt-[18px] sm:text-[17px]">
            Paste a business's website. We open it on a phone, check speed, accessibility and local SEO, and an AI judges the enquiry
            checklist, with evidence you can see.
          </p>

          <form onSubmit={onSubmit} noValidate className="glass mt-[22px] max-w-[580px] p-2 transition-colors focus-within:border-link/70 focus-within:ring-2 focus-within:ring-link/40 sm:mt-[30px]">
            <div className="flex flex-wrap items-center gap-2 sm:flex-nowrap">
              <label htmlFor="url" className="sr-only">
                Website address
              </label>
              {!/^[a-z]+:\/\//i.test(url) && (
                <span className="hidden pl-[18px] font-mono text-[15px] text-[#777] sm:inline" aria-hidden="true">
                  https://
                </span>
              )}
              <input
                ref={input}
                id="url"
                inputMode="url"
                autoComplete="url"
                placeholder="examplebakery.pt"
                value={url}
                onChange={(e) => setUrl(e.target.value)}
                onBlur={() => setTouched(true)}
                aria-invalid={invalid}
                aria-describedby="url-hint"
                className="h-[52px] min-w-0 flex-1 basis-full bg-transparent px-3.5 font-mono text-[15px] text-white outline-none placeholder:text-[#666] focus-visible:outline-none sm:h-14 sm:basis-auto sm:px-0"
              />
              <button type="submit" disabled={submitting || outOfAudits} aria-busy={submitting} className="btn-solid h-[52px] flex-1 text-[15px] sm:h-14 sm:flex-none">
                {submitting ? 'Starting…' : 'Run audit'}
                {!submitting && (
                  <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" aria-hidden="true">
                    <path d="M5 12h14M13 6l6 6-6 6" />
                  </svg>
                )}
              </button>
            </div>
          </form>
          <p id="url-hint" aria-live="polite" className={`mt-3.5 max-w-[580px] text-[13.5px] ${invalid ? 'text-fail' : 'text-muted'}`}>
            {invalid ? "That doesn't look like a website address." : hint.message ?? 'Usually 30–60 seconds · public pages only · robots.txt respected'}
          </p>
          {serverError && (
            <p role="alert" className="mt-3 max-w-[580px] text-[14px] text-fail">
              {serverError}
            </p>
          )}
          {outOfAudits && (
            <p className="mt-3.5 flex max-w-[580px] items-center gap-2.5 text-[14px] text-warn">
              <span className="h-1.5 w-1.5 flex-none rounded-full bg-warn shadow-[0_0_10px_#F5C065]" aria-hidden="true" />
              You've used today's {limit} audits. They reset at midnight UTC.
            </p>
          )}

          {hero?.kind === 'last' && (
            <Link
              to={hero.href}
              className="mt-[22px] flex max-w-[580px] items-center gap-3.5 rounded-[18px] border border-white/[.12] bg-gradient-to-b from-white/[.07] to-white/[.02] p-3 text-white xl:hidden"
            >
              <span className="relative h-16 w-16 flex-none overflow-hidden rounded-xl" aria-hidden="true">
                <img src={hero.shot} alt="" className="w-full brightness-[.4] grayscale" />
              </span>
              <span className="min-w-0">
                <span className="block font-mono text-[10.5px] uppercase tracking-[.08em] text-link">Your last audit</span>
                <span className="block truncate font-mono text-[12.5px] text-[#d6d6d6]">{siteLabel(hero.audit.input_url)}</span>
                <Score score={hero.audit.score} className="text-[30px]" />
              </span>
              {heroSite && <Trend scores={heroSite.scores} className="ml-auto h-[22px]" />}
            </Link>
          )}
        </div>

        <div className="hidden xl:block">
          {hero && (
            <HeroVisual
              shot={hero.shot}
              site={siteLabel(hero.audit.input_url)}
              markers={hero.markers}
              card={hero.kind === 'last' ? <LastCard hero={hero} runs={heroSite?.runs.length ?? 1} scores={heroSite?.scores ?? []} /> : <ExampleCard hero={hero} />}
            />
          )}
        </div>
      </section>

      <section className="mt-10 sm:mt-14" aria-labelledby="sites-h">
        {loadError && (
          <p role="alert" className="text-fail">
            Couldn't load your audits. {loadError}
          </p>
        )}
        {audits === null && !loadError && (
          <p aria-busy="true" className="text-muted">
            Loading your audits…
          </p>
        )}

        {audits?.length === 0 && (
          <>
            <p className="eyebrow">Your sites</p>
            <h2 id="sites-h" className="mt-3 text-[30px] font-medium leading-none tracking-[-.045em] sm:text-4xl">
              Nothing checked <span className="serif-i text-[1.06em] text-muted">yet</span>
            </h2>
            <p className="mt-4 text-muted">No audits yet. Paste a website above to run your first one.</p>
            <ol className="mt-6 grid gap-5 rounded-[20px] border border-dashed border-white/[.16] bg-white/[.015] p-[22px] sm:grid-cols-3 sm:gap-7 sm:p-8">
              <Step n="01" title="Phone">We open the site on a real phone-sized browser and capture the first screen.</Step>
              <Step n="02" title="Measure">Speed, accessibility and local search basics, measured, not guessed.</Step>
              <Step n="03" title="Judge">An AI checks the enquiry checklist and points at the evidence on the page.</Step>
            </ol>
          </>
        )}

        {audits && audits.length > 0 && (
          <>
            <div className="mb-[22px] flex flex-col items-start gap-2.5 sm:flex-row sm:items-end sm:justify-between">
              <div>
                <p className="eyebrow">Your sites</p>
                <h2 id="sites-h" className="mt-3 text-[30px] font-medium leading-none tracking-[-.045em] sm:text-4xl">
                  Sites you've <span className="serif-i text-[1.06em] text-muted">checked</span>
                </h2>
              </div>
              {otherSites.length > CARDS_SHOWN && (
                <button type="button" aria-expanded={showAllSites} onClick={() => setShowAllSites((v) => !v)} className="font-medium text-link">
                  {showAllSites ? 'Show fewer' : `Show all ${sites.length} sites`} →
                </button>
              )}
            </div>
            {shownSites.length > 0 && (
              <div className="grid gap-3 sm:grid-cols-2 sm:gap-[18px] lg:grid-cols-3">
                {shownSites.map((s) => {
                  const path = s.runs.find((r) => r.screenshot_path)?.screenshot_path;
                  return <SiteCard key={s.key} site={s} thumb={path ? thumbs.get(path) ?? null : null} onRerun={rerun} />;
                })}
              </div>
            )}
            <AllRuns audits={audits} />
          </>
        )}
      </section>
    </main>
  );
}

function LastCard({ hero, runs, scores }: { hero: Hero; runs: number; scores: number[] }) {
  return (
    <div className="glass rounded-[18px] p-4 px-[18px] backdrop-blur-md">
      <span className="inline-flex rounded-full bg-link/[.12] px-2.5 py-[3px] font-mono text-[11px] uppercase tracking-[.08em] text-link">Your last audit</span>
      <p className="mt-2.5 truncate font-mono text-[13px] text-[#d6d6d6]">{siteLabel(hero.audit.input_url)}</p>
      <Score score={hero.audit.score} className="mt-2 block text-[46px]" />
      {scores.length >= MIN_RUNS_FOR_TREND && <Trend scores={scores} className="mt-3" />}
      <p className="mt-2 text-[12.5px] text-muted">
        {runs} run{runs === 1 ? '' : 's'} · {fmtWhen(hero.audit.created_at)}
      </p>
      <Link to={hero.href} className="mt-3 block text-[14px] font-medium">
        Open report →
      </Link>
    </div>
  );
}

function ExampleCard({ hero }: { hero: Hero }) {
  return (
    <div className="glass rounded-[18px] p-4 px-[18px] backdrop-blur-md">
      <span className="inline-flex rounded-full bg-link/[.12] px-2.5 py-[3px] font-mono text-[11px] uppercase tracking-[.08em] text-link">Example</span>
      <p className="mt-2.5 truncate font-mono text-[13px] text-[#d6d6d6]">{siteLabel(hero.audit.input_url)}</p>
      <Score score={hero.audit.score} className="mt-2 block text-[46px]" />
      <p className="mt-3 text-[12.5px] leading-normal text-muted">A real audit of a public site, so you can see what you'll get. Your results replace this.</p>
      <Link to={hero.href} className="mt-3 block text-[14px] font-medium">
        See the example report →
      </Link>
    </div>
  );
}

function Step({ n, title, children }: { n: string; title: string; children: ReactNode }) {
  return (
    <li className="text-[14.5px] text-[#bdbdbd]">
      <span className="mb-2 block font-mono text-xs font-medium uppercase tracking-[.08em] text-link">
        {n} · {title}
      </span>
      {children}
    </li>
  );
}

function AllRuns({ audits }: { audits: AuditRow[] }) {
  return (
    <details className="group mt-5 rounded-[18px] border border-white/[.09] bg-white/[.02]">
      <summary className="flex cursor-pointer list-none items-center justify-between rounded-[18px] px-[22px] py-4 text-[14.5px] [&::-webkit-details-marker]:hidden">
        <span>
          All runs <span className="ml-2 text-muted">{audits.length === 50 ? 'latest 50' : audits.length}</span>
        </span>
        <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" aria-hidden="true" className="text-muted transition-transform group-open:rotate-180">
          <path d="M6 9l6 6 6-6" />
        </svg>
      </summary>
      <div className="overflow-x-auto border-t border-white/[.06]">
        <table className="w-full min-w-[640px] text-left text-sm">
          <thead className="font-mono text-[11px] uppercase tracking-[.08em] text-muted">
            <tr>
              <th scope="col" className="px-[22px] py-3 font-normal">Site</th>
              <th scope="col" className="py-3 pr-4 font-normal">Run</th>
              <th scope="col" className="py-3 pr-4 font-normal">Score</th>
              <th scope="col" className="py-3 pr-4 font-normal">Status</th>
              <th scope="col" className="py-3 pr-[22px] font-normal">
                <span className="sr-only">Link</span>
              </th>
            </tr>
          </thead>
          <tbody>
            {audits.map((a) => {
              const link = runLink(a);
              return (
                <tr key={a.id} className="border-t border-white/[.06]">
                  <td className="px-[22px] py-3 font-mono">{siteLabel(a.input_url)}</td>
                  <td className="py-3 pr-4 text-muted">{fmtWhen(a.created_at)}</td>
                  <td className="py-3 pr-4 font-mono">{a.status === 'complete' || a.status === 'partial' ? a.score ?? '—' : '—'}</td>
                  <td className="py-3 pr-4">
                    <StatusBadge status={a.status} />
                    {a.error_code && <span className="ml-2 text-muted">{errorCopy(a.error_code).message}</span>}
                  </td>
                  <td className="py-3 pr-[22px] text-right">
                    <Link to={link.to} aria-label={`${link.label}: ${siteLabel(a.input_url)}, ${fmtWhen(a.created_at)}`}>
                      Open
                    </Link>
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    </details>
  );
}
