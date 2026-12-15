import { BOT_USER_AGENT_NAME, BOT_VERSION, MAX_PAGE_BYTES, MAX_REDIRECTS, MOBILE_VIEWPORT, NAV_TIMEOUT_MS, RETENTION_DAYS } from '@second-look/shared';
import type { ReactNode } from 'react';
import { Link } from 'react-router';
import { AUDITS_PER_USER_PER_DAY, CONTACT_EMAIL } from '../lib/supabase.ts';

const UPDATED = '14 December 2026';

function Page({ title, children }: { title: string; children: ReactNode }) {
  return (
    <main className="mx-auto max-w-[720px] px-5 pb-24 pt-6 sm:px-10 sm:pt-10">
      <p role="note" className="mb-8 rounded-xl border border-warn/35 bg-warn/[.07] px-4 py-3 text-sm text-warn">
        Draft. Review before launch. This is not legal advice.
      </p>
      <p className="eyebrow">Second Look · by GC Studio</p>
      <h1 className="mt-4 text-[32px] font-medium leading-tight tracking-[-.03em] sm:text-[40px]">{title}</h1>
      <p className="mt-2 text-sm text-muted">Last updated {UPDATED}</p>
      <div className="mt-10 space-y-8 text-[15.5px] leading-relaxed text-white/90">{children}</div>
      <nav aria-label="Legal" className="mt-16 flex flex-wrap gap-5 border-t border-white/[.08] pt-6 text-sm">
        <Link to="/" className="text-muted hover:text-white">Home</Link>
        <Link to="/privacy" className="text-muted hover:text-white">Privacy</Link>
        <Link to="/terms" className="text-muted hover:text-white">Terms</Link>
        <Link to="/bot" className="text-muted hover:text-white">Our crawler</Link>
      </nav>
    </main>
  );
}

function S({ h, children }: { h: string; children: ReactNode }) {
  return (
    <section className="space-y-3">
      <h2 className="text-[19px] font-medium tracking-[-.02em] text-white">{h}</h2>
      {children}
    </section>
  );
}

function List({ items }: { items: ReactNode[] }) {
  return (
    <ul className="list-disc space-y-1.5 pl-5 marker:text-dim">
      {items.map((x, i) => (
        <li key={i}>{x}</li>
      ))}
    </ul>
  );
}

/** The contact address from config; until it is set, says so instead of inventing one. */
function Contact() {
  if (!CONTACT_EMAIL) return <span className="text-warn">[contact address to be added before launch]</span>;
  return (
    <a href={`mailto:${CONTACT_EMAIL}`} className="text-link underline underline-offset-2">
      {CONTACT_EMAIL}
    </a>
  );
}

export function Privacy() {
  return (
    <Page title="Privacy">
      <S h="Who runs Second Look">
        <p>Second Look is run by GC Studio in Lisbon, Portugal. Questions or requests about your data: <Contact />.</p>
      </S>
      <S h="What we store">
        <List
          items={[
            'Your email address, used only to sign you in with an emailed link. There is no password.',
            'Each audit you run: the address you entered, the steps and their results, the scores, the checklist answers with their evidence, the fixes, the plain-English summary and, if you make one, the share link.',
            `Files from each audit: a screenshot of the page's first screen on a ${MOBILE_VIEWPORT.width}px phone, the page's HTML and the PDF report. They sit in private storage and are only opened through short-lived signed links.`,
            'Any answer you flag as wrong, with your optional note.',
            `A daily count of your audits (${AUDITS_PER_USER_PER_DAY} a day) and, to stop abuse, a scrambled form of the network address an audit was started from.`,
          ]}
        />
        <p>We store what the audited website shows publicly. We don’t ask for anything else about the business or its customers.</p>
      </S>
      <S h="How long we keep it">
        <p>
          Audits and their files are deleted automatically {RETENTION_DAYS} days after they were run, and their share links stop working. The one exception is the sample report on the home page, which is kept for as long as it is shown there.
        </p>
      </S>
      <S h="Deleting your account">
        <p>
          On the Account page, choose Delete account. Your account and every audit, report, screenshot, PDF, share link and flag are deleted straight away. You can also ask by email: <Contact />.
        </p>
      </S>
      <S h="Who else handles the data">
        <List
          items={[
            'Anthropic (Claude AI) receives the phone screenshot and the page text of the site being audited, to answer the checklist and write the summary. It does not receive your email address.',
            'Google PageSpeed Insights receives the address of the site being audited, to measure speed and accessibility.',
            'Supabase stores the database and files and handles sign-in, including sending the sign-in emails. Vercel hosts the website. Railway runs the audit worker.',
            'Sentry (error reporting, stored in the EU) receives technical details when something breaks: the error, the page address with any tokens removed, and the browser and device type. Not your email, and Sentry is set not to store IP addresses.',
          ]}
        />
      </S>
      <S h="Cookies and tracking">
        <p>There are no tracking or advertising cookies, so there is no cookie banner. Your browser keeps your sign-in in local storage on your device so you stay signed in.</p>
      </S>
      <S h="Your rights">
        <p>
          Under the GDPR you can ask to see, correct, export or delete your data, or object to how it’s used: <Contact />. You can also complain to the Portuguese data protection authority, CNPD.
        </p>
      </S>
    </Page>
  );
}

export function Terms() {
  return (
    <Page title="Terms">
      <S h="The service">
        <p>
          Second Look audits a public website the way a customer on a phone sees it and reports what may be costing it enquiries. It is free, with {AUDITS_PER_USER_PER_DAY} audits per account per day, and is provided as it is.
        </p>
      </S>
      <S h="What you may audit">
        <List
          items={[
            'Only public websites. Addresses on private networks are refused.',
            'Sites whose robots.txt asks crawlers not to visit are not audited.',
            'Don’t use Second Look to overload a site, get around its access controls, or for anything unlawful.',
          ]}
        />
      </S>
      <S h="How to read the results">
        <p>
          Speed and accessibility come from Google PageSpeed. Search basics are read from the page’s code. The enquiry checklist is answered by rules and an AI looking at one phone screenshot and the page text, so answers can be wrong. Each one shows its evidence and confidence, and low-confidence answers are marked Unsure. Fixes come from a fixed library. Results are guidance, not a promise of more enquiries.
        </p>
      </S>
      <S h="Share links and reports">
        <p>A share link shows that one report to anyone who has the link, until you delete the audit or it is deleted after {RETENTION_DAYS} days.</p>
      </S>
      <S h="Liability">
        <p>As far as the law allows, GC Studio is not liable for decisions made on the basis of an audit, or for any loss from using or not being able to use the service.</p>
      </S>
      <S h="Changes and contact">
        <p>
          These terms may change; the date above shows the latest version. Portuguese law applies. Contact: <Contact />.
        </p>
      </S>
    </Page>
  );
}

export function Bot() {
  return (
    <Page title="Our crawler">
      <S h="What it is">
        <p>
          When someone runs an audit, Second Look visits that one site once, as a person on a phone would. Its user agent is <code className="font-mono text-[14px]">{BOT_USER_AGENT_NAME}/{BOT_VERSION}</code>, with a link to this page.
        </p>
      </S>
      <S h="How it behaves">
        <List
          items={[
            <>It reads <code className="font-mono text-[14px]">robots.txt</code> first and doesn’t audit a site that disallows it. If robots.txt can’t be read because of a server error, it goes ahead and says so.</>,
            `It loads the page in a ${MOBILE_VIEWPORT.width}×${MOBILE_VIEWPORT.height} phone-sized browser, follows at most ${MAX_REDIRECTS} redirects, gives up after ${NAV_TIMEOUT_MS / 1000} seconds and reads at most ${MAX_PAGE_BYTES / 1024 / 1024} MB.`,
            'It loads the page’s own files a few at a time and backs off when the server says it is busy (HTTP 429 or 503).',
            'It visits only the address it was given. It doesn’t follow links, fill in forms or log in.',
            'It never visits private or internal network addresses.',
            'Separately, Google PageSpeed Insights loads the page once to measure speed and accessibility, as Google’s own crawler.',
          ]}
        />
      </S>
      <S h="Blocking it">
        <p>Add this to your robots.txt and audits of your site will be refused:</p>
        <pre className="overflow-x-auto rounded-xl border border-white/10 bg-white/[.03] p-4 font-mono text-[13.5px]">{`User-agent: ${BOT_USER_AGENT_NAME}\nDisallow: /`}</pre>
        <p>Anything else: <Contact />.</p>
      </S>
    </Page>
  );
}

export function NotFound() {
  return (
    <main className="mx-auto max-w-[560px] px-5 pb-24 pt-20 text-center">
      <p className="eyebrow">404</p>
      <h1 className="mt-4 text-[32px] font-medium tracking-[-.03em] sm:text-[40px]">Page not found</h1>
      <p className="mt-3 text-muted">That address doesn’t lead anywhere here.</p>
      <div className="mt-8 flex flex-wrap justify-center gap-2.5">
        <Link to="/" className="btn-ghost h-11 px-5 text-sm">Home</Link>
        <Link to="/audits" className="btn-solid h-11 px-5 text-sm">Your audits</Link>
      </div>
    </main>
  );
}
