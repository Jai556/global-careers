import Link from 'next/link';
import JobCard from '@/components/JobCard/JobCard';
import ResultsPagination from '@/components/Filters/ResultsPagination';
import CurrencySync from '@/components/Currency/CurrencySync';
import { buildJobsUrl, RESULTS_PER_PAGE, SEO_ROLE_LANDINGS, type JobSearchParams } from '@/lib/jobSearch';
import type { DisplayCurrency } from '@/lib/currency';
import { COUNTRIES } from '@/data/countries';
import Sky from '@/components/Sky/Sky';
import styles from './LandingResultsView.module.css';
import type { Job } from '@/types/job';

type ListJob = Omit<Job, 'job_description' | 'education_required' | 'language'> & {
  job_description?: string | null;
};

const SITE_URL = (
  process.env.NEXT_PUBLIC_SITE_URL ||
  process.env.BACKEND_API_URL ||
  'https://www.globalcareers.page'
).replace(/\/$/, '');

interface LandingResultsViewProps {
  heading: string;
  description: string;
  canonicalPath: string;
  filterParams: Record<string, string>;
  count: number;
  page: number;
  jobs: ListJob[];
  searchParamsForPagination: JobSearchParams;
  displayCurrency?: DisplayCurrency;
  ratesToInr?: Record<string, number>;
  viewerCountry?: string;
}

export default function LandingResultsView({
  heading,
  description,
  canonicalPath,
  filterParams,
  count,
  page,
  jobs,
  searchParamsForPagination,
  displayCurrency,
  ratesToInr,
  viewerCountry
}: LandingResultsViewProps) {
  const interactiveSearchHref = buildJobsUrl(filterParams);
  const breadcrumbJsonLd = {
    '@context': 'https://schema.org',
    '@type': 'BreadcrumbList',
    itemListElement: [
      { '@type': 'ListItem', position: 1, name: 'Home', item: SITE_URL },
      { '@type': 'ListItem', position: 2, name: 'Jobs', item: `${SITE_URL}/jobs` },
      { '@type': 'ListItem', position: 3, name: heading, item: `${SITE_URL}${canonicalPath}` }
    ]
  };

  return (
    <Sky
      above={
        <nav aria-label="Breadcrumb">
          <Link href="/">Home</Link> / <Link href="/jobs">Jobs</Link>
        </nav>
      }
      title={heading}
      intro={
        <>
          <p>{description}</p>
          <p className={styles.summary}>
            <strong>{count.toLocaleString('en-US')} {count === 1 ? 'open role' : 'open roles'}</strong>
            <Link href={interactiveSearchHref}>Filter these jobs</Link>
          </p>
        </>
      }
    >
      {displayCurrency && ratesToInr && (
        <CurrencySync initialCurrency={displayCurrency} ratesToInr={ratesToInr} />
      )}
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{ __html: JSON.stringify(breadcrumbJsonLd) }}
      />

      {jobs.length === 0 ? (
        <div className={styles.empty}>
          <h2>{count > 0 ? 'There are no more jobs on this page' : 'No open jobs here right now'}</h2>
          <Link href={count > 0 ? canonicalPath : '/jobs'}>{count > 0 ? 'Back to the first page' : 'Browse all open jobs'}</Link>
        </div>
      ) : (
        jobs.map(job => (
          <JobCard key={job.job_id} job={job} displayCurrency={displayCurrency} ratesToInr={ratesToInr} viewerCountry={viewerCountry} />
        ))
      )}

      <ResultsPagination
        path={canonicalPath}
        params={searchParamsForPagination}
        page={page}
        totalPages={Math.max(1, Math.ceil(count / RESULTS_PER_PAGE))}
        hasMore={count > page * RESULTS_PER_PAGE}
      />

      <section className={styles.related} aria-label="Related job pages">
        <div>
          <h2>By role</h2>
          <ul>
            {SEO_ROLE_LANDINGS.map(role => (
              <li key={role.slug}><Link href={`/jobs/role/${role.slug}`}>{role.title}</Link></li>
            ))}
          </ul>
        </div>
        <div>
          <h2>By country</h2>
          <ul>
            {COUNTRIES.map(c => (
              <li key={c.slug}><Link href={`/jobs/country/${c.slug}`}>{c.name}</Link></li>
            ))}
          </ul>
        </div>
      </section>
    </Sky>
  );
}
