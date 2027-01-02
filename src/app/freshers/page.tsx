import type { Metadata } from 'next';
import { unstable_cache } from 'next/cache';
import Link from 'next/link';
import CurrencySync from '@/components/Currency/CurrencySync';
import ResultsPagination from '@/components/Filters/ResultsPagination';
import JobCard from '@/components/JobCard/JobCard';
import Sky from '@/components/Sky/Sky';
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
const DESCRIPTION = 'Fresher jobs and internships in India and remote, newest first. Apply on the original listing.';
/** Repeats are removed after loading, so this caps the list. There are about 50 matching jobs today. */
const MAX_JOBS = 500;

const getCachedFresherJobs = unstable_cache(
  async (view: FresherView, page: number) => {
    const where = fresherWhere(view);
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
  const view = getFresherView(query.show);
  const page = getResultsPage(query.page);
  const [{ count, jobs }, { currency, ratesToInr }] = await Promise.all([
    getCachedFresherJobs(view, page),
    getRequestCurrencyContext()
  ]);
  const viewPath = (key: FresherView) => (key === 'all' ? PATH : `${PATH}?show=${key}`);

  return (
    <Sky
      title={TITLE}
      intro={
        <>
          <p>In India and remote, newest first.</p>
          <nav className={styles.views} aria-label="Choose jobs">
            {(Object.keys(FRESHER_VIEWS) as FresherView[]).map(key => (
              <Link key={key} href={viewPath(key)} scroll={false} aria-current={key === view ? 'page' : undefined}>
                {FRESHER_VIEWS[key]}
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
          {view !== 'india' && ' Some remote jobs only hire in one country, so check the location before you apply.'}
        </p>
      )}
      {jobs.length === 0 ? (
        <div className={styles.empty}>
          <h2>{count > 0 ? 'There are no more jobs on this page' : 'No open jobs here right now'}</h2>
          <Link href={count > 0 ? viewPath(view) : view === 'all' ? '/jobs' : PATH}>
            {count > 0 ? 'Back to the first page' : view === 'all' ? 'Browse all open jobs' : 'See all fresher jobs'}
          </Link>
        </div>
      ) : (
        jobs.map(job => <JobCard key={job.job_id} job={job} displayCurrency={currency} ratesToInr={ratesToInr} />)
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
