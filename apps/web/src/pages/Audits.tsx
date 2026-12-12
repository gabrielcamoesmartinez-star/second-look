import { errorCopy, type AuditRow, type FixRow, type SiteRow } from '@second-look/shared';
import { useEffect, useMemo, useRef, useState, type FormEvent, type ReactNode } from 'react';
import { Link, useNavigate } from 'react-router';
import { HeroVisual, MiniEvidence } from '../components/HeroVisual.tsx';
import { Delta, fmtWhen, runLink, Score, SiteCard } from '../components/SiteBits.tsx';
import { StatusBadge } from '../components/StatusBadge.tsx';
import { createAudit, getChecksAndFixes, getSharedReport, listAudits, listSites, signedArtifactUrls } from '../lib/api.ts';
import { EXAMPLE_SHARE_TOKEN } from '../lib/example.ts';
import { heroSite, isActive, orderSites, pickHeroMarkers, siteLabel, untilReset, type HeroMarker } from '../lib/home.ts';
import { useQuota } from '../lib/quota.tsx';
import { urlHint } from '../lib/urlHint.ts';

const CARDS_SHOWN = 3;

interface Hero {
  kind: 'last' | 'example';
  site: string;
  score: number | null;
  scores: number[];
  runs: number;
  at: string;
  shot: string;
  markers: HeroMarker[];
  topFix: FixRow | null;
  fixCount: number;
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
  const [sites, setSites] = useState<SiteRow[] | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [hero, setHero] = useState<Hero | null>(null);
  const [showAllSites, setShowAllSites] = useState(false);

  useEffect(() => {
    listSites().then(setSites, (e: Error) => setLoadError(e.message));
  }, []);

  const last = useMemo(() => (sites ? heroSite(sites) : null), [sites]);
  const active = useMemo(() => (sites ?? []).filter(isActive), [sites]);
  const others = useMemo(() => orderSites((sites ?? []).filter((s) => s !== last)), [sites, last]);
  const totalRuns = (sites ?? []).reduce((n, s) => n + s.runs, 0);
  const returning = (sites?.length ?? 0) > 0;

  // Hero: your newest finished audit, or (before your first one) the labelled example.
  useEffect(() => {
    if (!sites) return;
    let cancelled = false;
    async function load(): Promise<Hero | null> {
      if (last?.finished_id && last.screenshot_path) {
        const [urls, { checks, fixes }] = await Promise.all([signedArtifactUrls([last.screenshot_path]), getChecksAndFixes(last.finished_id)]);
        const shot = urls.get(last.screenshot_path);
        if (!shot) return null;
        return {
          kind: 'last',
          site: last.site,
          score: last.finished_score,
          scores: last.scores,
          runs: last.runs,
          at: last.finished_at!,
          shot,
          markers: pickHeroMarkers(checks),
          topFix: fixes[0] ?? null,
          fixCount: fixes.length,
          href: `/audits/${last.finished_id}`,
        };
      }
      if (sites!.length > 0) return null;
      const res = await getSharedReport(EXAMPLE_SHARE_TOKEN);
      if (!res.ok || !res.screenshotUrl) return null;
      const { audit, checks, fixes } = res.report;
      return {
        kind: 'example',
        site: siteLabel(audit.input_url),
        score: audit.score,
        scores: [],
        runs: 1,
        at: audit.created_at,
        shot: res.screenshotUrl,
        markers: pickHeroMarkers(checks),
        topFix: fixes[0] ?? null,
        fixCount: fixes.length,
        href: `/r/${EXAMPLE_SHARE_TOKEN}`,
      };
    }
    load().then(
      (h) => !cancelled && setHero(h),
      () => !cancelled && setHero(null),
    );
    return () => {
      cancelled = true;
    };
  }, [sites, last]);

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

  const shownSites = showAllSites ? others : others.slice(0, CARDS_SHOWN);

  return (
    <main className="mx-auto max-w-[1280px] px-5 pb-16 sm:px-10 sm:pb-24">
      {active.length > 0 && (
        <div className="mt-3 space-y-2" role="status">
          {active.map((s) => (
            <Link
              key={s.latest_id}
              to={`/audits/${s.latest_id}/running`}
              className="flex flex-wrap items-center gap-x-3 gap-y-1 rounded-2xl border border-link/30 bg-link/[.08] px-4 py-3 text-[14px] text-white sm:px-5"
            >
              <span className="relative flex h-2.5 w-2.5" aria-hidden="true">
                <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-link opacity-60" />
                <span className="relative inline-flex h-2.5 w-2.5 rounded-full bg-link" />
              </span>
              <span>
                {s.latest_status === 'queued' ? 'Waiting to audit' : 'Auditing'} <span className="font-mono">{s.site}</span>
              </span>
              <span className="ml-auto font-medium text-link">Watch progress →</span>
            </Link>
          ))}
        </div>
      )}

      <section className="grid items-center gap-10 pt-3 sm:pt-7 xl:grid-cols-[1fr_600px]" aria-labelledby="new-audit">
        <div>
          <p className="eyebrow">New audit</p>
          {returning ? (
            <h1 id="new-audit" className="mt-[18px] max-w-[580px] text-[36px] font-medium leading-[1.05] tracking-[-.045em] sm:text-[46px]">
              Check another <span className="serif-i chrome-text text-[1.07em] tracking-[-.03em]">site</span>
            </h1>
          ) : (
            <>
              <h1 id="new-audit" className="mt-[18px] max-w-[580px] text-[40px] font-medium leading-[1.02] tracking-[-.05em] sm:text-[58px]">
                Where is this site losing <span className="serif-i chrome-text text-[1.07em] tracking-[-.03em]">enquiries</span>?
              </h1>
              <p className="mt-3.5 max-w-[520px] text-[15.5px] leading-relaxed text-[#a8a8a8] sm:mt-[18px] sm:text-[17px]">
                Paste a business's website. We open it on a phone, check speed, accessibility and local SEO, and an AI judges the enquiry
                checklist, with evidence you can see.
              </p>
            </>
          )}

          <form
            onSubmit={onSubmit}
            noValidate
            className="glass mt-[22px] max-w-[580px] p-2 transition-colors focus-within:border-link/70 focus-within:ring-2 focus-within:ring-link/40 sm:mt-[30px]"
          >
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
            <div className="mt-3.5 max-w-[580px] rounded-2xl border border-warn/25 bg-warn/[.06] p-4">
              <p className="flex items-center gap-2.5 text-[14px] text-warn">
                <span className="h-1.5 w-1.5 flex-none rounded-full bg-warn shadow-[0_0_10px_#F5C065]" aria-hidden="true" />
                You've used today's {limit} audits. New ones in {untilReset()} (midnight UTC).
              </p>
              {hero?.kind === 'last' && (
                <Link to={hero.href} className="btn-ghost mt-3 h-10 text-[14px]">
                  Meanwhile, open your latest report →
                </Link>
              )}
            </div>
          )}

          {hero && (
            <div className="mt-[22px] max-w-[580px] rounded-[20px] border border-white/[.12] bg-gradient-to-b from-white/[.07] to-white/[.02] p-4 xl:hidden">
              <Chip kind={hero.kind} />
              <MiniEvidence shot={hero.shot} site={hero.site} markers={hero.markers} />
              <HeroSummary hero={hero} />
            </div>
          )}
        </div>

        <div className="hidden xl:block">
          {hero && (
            <HeroVisual
              shot={hero.shot}
              site={hero.site}
              markers={hero.markers}
              card={
                <div className="glass rounded-[18px] p-4 px-[18px]">
                  <Chip kind={hero.kind} />
                  <HeroSummary hero={hero} compact />
                </div>
              }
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
        {sites === null && !loadError && (
          <p aria-busy="true" className="text-muted">
            Loading your audits…
          </p>
        )}

        {sites?.length === 0 && (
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

        {sites && sites.length > 0 && (
          <>
            <div className="mb-[22px] flex flex-col items-start gap-2.5 sm:flex-row sm:items-end sm:justify-between">
              <div>
                <p className="eyebrow">Your sites · {sites.length}</p>
                <h2 id="sites-h" className="mt-3 text-[30px] font-medium leading-none tracking-[-.045em] sm:text-4xl">
                  Sites you've <span className="serif-i text-[1.06em] text-muted">checked</span>
                </h2>
              </div>
              {others.length > CARDS_SHOWN && (
                <button type="button" aria-expanded={showAllSites} onClick={() => setShowAllSites((v) => !v)} className="font-medium text-link">
                  {showAllSites ? 'Show fewer' : `Show all ${others.length} other sites`} →
                </button>
              )}
            </div>
            {shownSites.length > 0 && (
              <div className="grid gap-3 sm:grid-cols-2 sm:gap-[18px] lg:grid-cols-3">
                {shownSites.map((s, i) => (
                  <SiteCard key={s.site} site={s} onRerun={rerun} i={i} />
                ))}
              </div>
            )}
            <AllRuns total={totalRuns} />
          </>
        )}
      </section>
    </main>
  );
}

function Chip({ kind }: { kind: Hero['kind'] }) {
  return (
    <span className="mb-3 inline-flex rounded-full bg-link/[.12] px-2.5 py-[3px] font-mono text-[11px] uppercase tracking-[.08em] text-link">
      {kind === 'last' ? 'Your last audit' : 'Example · a real audit'}
    </span>
  );
}

function HeroSummary({ hero, compact = false }: { hero: Hero; compact?: boolean }) {
  return (
    <div className={compact ? '' : 'mt-4 border-t border-white/[.08] pt-4'}>
      <p className="truncate font-mono text-[13px] text-[#d6d6d6]">{hero.site}</p>
      <div className="mt-2 flex flex-wrap items-end gap-x-3 gap-y-1">
        <Score score={hero.score} className={compact ? 'text-[42px]' : 'text-[38px]'} />
        {hero.kind === 'last' && <Delta scores={hero.scores} />}
      </div>
      <div className="mt-3.5 border-t border-white/[.08] pt-3">
        {hero.topFix ? (
          <>
            <p className="font-mono text-[11px] uppercase tracking-[.08em] text-muted">
              Fix first{hero.fixCount > 1 ? ` · 1 of ${hero.fixCount}` : ''}
            </p>
            <p className="mt-1 text-[14px] leading-snug text-white">{hero.topFix.title}</p>
          </>
        ) : (
          <p className="text-[14px] text-muted">Nothing to fix from these checks.</p>
        )}
      </div>
      <Link to={hero.href} className="mt-3 block text-[14px] font-medium">
        {hero.kind === 'last' ? 'Open report →' : 'See the example report →'}
      </Link>
      {hero.kind === 'example' && <p className="mt-2 text-[12.5px] text-muted">Your own results replace this.</p>}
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

/** Every run, newest first, 50 at a time. Loads when opened. */
function AllRuns({ total }: { total: number }) {
  const [rows, setRows] = useState<AuditRow[] | null>(null);
  const [count, setCount] = useState(total);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function more() {
    setLoading(true);
    try {
      const page = await listAudits(rows?.length ?? 0);
      setRows((r) => [...(r ?? []), ...page.rows]);
      if (page.total !== null) setCount(page.total);
      setError(null);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Failed to load');
    } finally {
      setLoading(false);
    }
  }

  return (
    <details
      className="group mt-5 rounded-[18px] border border-white/[.09] bg-white/[.02]"
      onToggle={(e) => {
        if ((e.currentTarget as HTMLDetailsElement).open && rows === null && !loading) void more();
      }}
    >
      <summary className="flex cursor-pointer list-none items-center justify-between rounded-[18px] px-[22px] py-4 text-[14.5px] [&::-webkit-details-marker]:hidden">
        <span>
          All runs <span className="ml-2 text-muted">{count}</span>
        </span>
        <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" aria-hidden="true" className="text-muted transition-transform group-open:rotate-180">
          <path d="M6 9l6 6 6-6" />
        </svg>
      </summary>
      <div className="border-t border-white/[.06]">
        {error && (
          <p role="alert" className="px-[22px] py-3 text-fail">
            Couldn't load your runs. {error}
          </p>
        )}
        {rows && (
          <div className="overflow-x-auto">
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
                {rows.map((a) => {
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
        )}
        {loading && (
          <p aria-busy="true" className="px-[22px] py-3 text-muted">
            Loading…
          </p>
        )}
        {rows && rows.length < count && !loading && (
          <button type="button" onClick={() => void more()} className="w-full border-t border-white/[.06] px-[22px] py-3 text-left text-[14px] font-medium text-link">
            Show {Math.min(50, count - rows.length)} more
          </button>
        )}
      </div>
    </details>
  );
}
