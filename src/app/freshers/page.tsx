import type { Metadata } from 'next';
import { unstable_cache } from 'next/cache';
import Link from 'next/link';
import CurrencySync from '@/components/Currency/CurrencySync';
import ResultsPagination from '@/components/Filters/ResultsPagination';
import JobCard from '@/components/JobCard/JobCard';
import Sky from '@/components/Sky/Sky';
import CountryPicker from '@/components/Country/CountryPicker';
import { ALL_COUNTRIES, countryInText, countryName, isCountryCode, isInCountry } from '@/lib/openTo';
import { getViewerCountry, openToWhere } from '@/lib/openToServer';
import { getRequestCurrencyContext } from '@/lib/currencyServer';
import {
  FRESHER_VIEWS,
  fresherWhere,
  getFresherView,
  getResultsPage,
  JOB_LIST_SELECT,
  RESULTS_PER_PAGE,
  withoutRepeats,
  type FresherView,
  type JobSearchParams
} from '@/lib/jobSearch';
import { prisma } from '@/lib/prisma';
import styles from './freshers.module.css';

export const dynamic = 'force-dynamic';

const PATH = '/freshers';
const TITLE = 'Jobs for freshers and interns';
const DESCRIPTION = 'Fresher jobs and internships for your country, newest first. Apply on the original listing.';
/** Repeats are removed after loading, so this caps the list. */
const MAX_JOBS = 500;

const getCachedFresherJobs = unstable_cache(
  async (view: FresherView, page: number, code: string) => {
    // Jobs the person can apply to, plus remote ones that do not say. Jobs for other places stay out.
    const place = code
      ? await openToWhere(
          code,
          (job, status) => view === 'local' ? isInCountry(job, code) : status === 'open' || (status === 'unknown' && job.remote_status === 'remote')
        )
      : {};
    const where = { AND: [fresherWhere(view), place] };
    const orderBy = [{ posted_date: 'desc' as const }, { job_id: 'asc' as const }];
    const openings = withoutRepeats(
      await prisma.job.findMany({
        where,
        orderBy,
        take: MAX_JOBS,
        select: { job_id: true, job_title: true, company_name: true, location: true }
      })
    );
    const ids = openings.slice((page - 1) * RESULTS_PER_PAGE, page * RESULTS_PER_PAGE).map(job => job.job_id);
    const jobs = ids.length
      ? await prisma.job.findMany({ where: { job_id: { in: ids } }, orderBy, select: JOB_LIST_SELECT })
      : [];
    return {
      count: openings.length,
      jobs: jobs.map(job => ({
        ...job,
        posted_date: job.posted_date.toISOString(),
        last_checked: job.last_checked.toISOString(),
        lastSeenAt: job.lastSeenAt?.toISOString() || null
      }))
    };
  },
  ['fresher-jobs'],
  { revalidate: 300 }
);

export const metadata: Metadata = {
  title: TITLE,
  description: DESCRIPTION,
  alternates: { canonical: PATH },
  openGraph: { type: 'website', siteName: 'Global Careers', title: TITLE, description: DESCRIPTION, url: PATH, images: '/opengraph-image' },
  twitter: { card: 'summary_large_image', title: TITLE, description: DESCRIPTION, images: '/opengraph-image' }
};

export default async function FreshersPage({ searchParams }: { searchParams: Promise<JobSearchParams> }) {
  const query = await searchParams;
  const viewerCountry = await getViewerCountry();
  const code = isCountryCode(viewerCountry) ? viewerCountry : '';
  const requested = getFresherView(query.show);
  const view = requested === 'local' && !code ? 'all' : requested;
  const page = getResultsPage(query.page);
  const [{ count, jobs }, { currency, ratesToInr }] = await Promise.all([
    getCachedFresherJobs(view, page, code),
    getRequestCurrencyContext()
  ]);
  const labels: Record<FresherView, string> = { all: 'All', local: `In ${countryInText(code)}`, remote: 'Remote', interns: 'Internships' };
  const viewPath = (key: FresherView) => (key === 'all' ? PATH : `${PATH}?show=${key}`);

  return (
    <Sky
      title={TITLE}
      intro={
        <>
          <p>{code ? 'For people in your country, newest first.' : 'From every country, newest first.'}</p>
          <div className={styles.country}>
            <CountryPicker value={code || ALL_COUNTRIES} label="Your country" allowAll />
          </div>
          <nav className={styles.views} aria-label="Choose jobs">
            {FRESHER_VIEWS.filter(key => code || key !== 'local').map(key => (
              <Link key={key} href={viewPath(key)} scroll={false} aria-current={key === view ? 'page' : undefined}>
                {labels[key]}
              </Link>
            ))}
          </nav>
        </>
      }
    >
      <CurrencySync initialCurrency={currency} ratesToInr={ratesToInr} />
      {count > 0 && (
        <p className={styles.note}>
          <strong>{count.toLocaleString('en-US')} {count === 1 ? 'job' : 'jobs'}</strong>
          {code && view !== 'local' && ' Remote jobs that do not say who can apply are included, so check before you apply.'}
        </p>
      )}
      {jobs.length === 0 ? (
        <div className={styles.empty}>
          <h2>{count > 0 ? 'There are no more jobs on this page' : `No fresher jobs here right now${code ? ` for ${countryName(code)}` : ''}`}</h2>
          {count > 0 ? (
            <Link href={viewPath(view)}>Back to the first page</Link>
          ) : view !== 'all' ? (
            <Link href={PATH}>See all fresher jobs</Link>
          ) : (
            <p>Choose “All countries” above, or <Link href="/jobs">browse every open job</Link>.</p>
          )}
        </div>
      ) : (
        jobs.map(job => <JobCard key={job.job_id} job={job} displayCurrency={currency} ratesToInr={ratesToInr} viewerCountry={code} />)
      )}
      {jobs.length > 0 && (
        <ResultsPagination
          path={PATH}
          params={view === 'all' ? {} : { show: view }}
          page={page}
          totalPages={Math.max(1, Math.ceil(count / RESULTS_PER_PAGE))}
          hasMore={count > page * RESULTS_PER_PAGE}
        />
      )}
    </Sky>
  );
}
