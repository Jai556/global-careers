import Link from 'next/link';
import JobCard from '@/components/JobCard/JobCard';
import ResultsPagination from '@/components/Filters/ResultsPagination';
import CurrencySync from '@/components/Currency/CurrencySync';
import { buildJobsUrl, RESULTS_PER_PAGE, SEO_ROLE_LANDINGS, type JobSearchParams } from '@/lib/jobSearch';
import type { DisplayCurrency } from '@/lib/currency';
import { COUNTRIES } from '@/data/countries';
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
  ratesToInr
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
    <div className="container" style={{ paddingTop: '2rem', paddingBottom: '4rem' }}>
      {displayCurrency && ratesToInr && (
        <CurrencySync initialCurrency={displayCurrency} ratesToInr={ratesToInr} />
      )}
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{ __html: JSON.stringify(breadcrumbJsonLd) }}
      />

      <nav aria-label="Breadcrumb" style={{ fontSize: '0.85rem', color: '#64748b', marginBottom: '1rem' }}>
        <Link href="/" style={{ color: '#0284c7' }}>Home</Link> /{' '}
        <Link href="/jobs" style={{ color: '#0284c7' }}>Jobs</Link> /{' '}
        <span>{heading}</span>
      </nav>

      <header style={{ background: '#ffffff', border: '1px solid #cbd5e1', borderRadius: '12px', padding: '1.5rem', marginBottom: '1.5rem' }}>
        <h1 style={{ margin: 0, fontSize: 'clamp(1.5rem, 3vw, 2rem)', fontWeight: 800, color: '#0f172a' }}>
          {heading}
        </h1>
        <p style={{ margin: '0.55rem 0 1rem', color: '#475569', fontSize: '0.98rem', maxWidth: '72ch', lineHeight: 1.55 }}>
          {description}
        </p>
        <div style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: '0.75rem' }}>
          <span
            style={{
              background: '#e0f2fe',
              color: '#0369a1',
              border: '1px solid #bae6fd',
              borderRadius: '999px',
              padding: '0.28rem 0.8rem',
              fontSize: '0.84rem',
              fontWeight: 700
            }}
          >
            {count} {count === 1 ? 'Live Role' : 'Live Roles'}
          </span>
          <Link
            href={interactiveSearchHref}
            style={{
              background: '#0f172a',
              color: '#ffffff',
              borderRadius: '8px',
              padding: '0.45rem 0.9rem',
              fontSize: '0.85rem',
              fontWeight: 600
            }}
          >
            Customize Filters &amp; Save Search →
          </Link>
        </div>
      </header>

      {jobs.length === 0 ? (
        <div style={{ background: '#ffffff', border: '1px dashed #cbd5e1', borderRadius: '12px', padding: '2.5rem 1.25rem', textAlign: 'center', marginBottom: '2rem' }}>
          <h2 style={{ margin: '0 0 0.5rem', color: '#0f172a' }}>No live openings right now for this track</h2>
          <p style={{ margin: '0 0 1rem', color: '#475569' }}>
            Explore all live jobs or broaden filters across countries and remote hubs.
          </p>
          <Link href="/jobs" style={{ color: '#0284c7', fontWeight: 600, textDecoration: 'underline' }}>
            Browse all open roles →
          </Link>
        </div>
      ) : (
        <div style={{ display: 'flex', flexDirection: 'column', gap: '1rem', marginBottom: '1.5rem' }}>
          {jobs.map(job => (
            <JobCard
              key={job.job_id}
              job={job}
              detailHref={`/jobs/${encodeURIComponent(job.job_id)}`}
              displayCurrency={displayCurrency}
              ratesToInr={ratesToInr}
            />
          ))}
        </div>
      )}

      <ResultsPagination
        path={canonicalPath}
        params={searchParamsForPagination}
        page={page}
        hasMore={count > page * RESULTS_PER_PAGE}
      />

      <section style={{ marginTop: '2.5rem', paddingTop: '1.5rem', borderTop: '1px solid #e2e8f0' }} aria-label="Related job pages">
        <h2 style={{ fontSize: '1.05rem', fontWeight: 700, color: '#0f172a', marginBottom: '0.75rem' }}>
          Related Role &amp; Country Pages
        </h2>
        <div style={{ display: 'flex', flexWrap: 'wrap', gap: '0.5rem' }}>
          {SEO_ROLE_LANDINGS.map(role => (
            <Link
              key={role.slug}
              href={`/jobs/role/${role.slug}`}
              style={{
                background: '#f8fafc',
                border: '1px solid #cbd5e1',
                borderRadius: '999px',
                padding: '0.32rem 0.72rem',
                fontSize: '0.82rem',
                color: '#334155'
              }}
            >
              {role.title}
            </Link>
          ))}
          {COUNTRIES.map(c => (
            <Link
              key={c.slug}
              href={`/jobs/country/${c.slug}`}
              style={{
                background: '#f8fafc',
                border: '1px solid #cbd5e1',
                borderRadius: '999px',
                padding: '0.32rem 0.72rem',
                fontSize: '0.82rem',
                color: '#334155'
              }}
            >
              {c.name} Jobs
            </Link>
          ))}
        </div>
      </section>
    </div>
  );
}
