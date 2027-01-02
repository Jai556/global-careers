import type { Metadata } from 'next';
import { Suspense } from 'react';
import Link from 'next/link';
import { redirect } from 'next/navigation';
import { prisma } from '../../lib/prisma';
import {
  getResultsPage,
  JOB_LIST_SELECT,
  jobSearchWhere,
  RESULTS_PER_PAGE,
  type JobSearchParams
} from '@/lib/jobSearch';
import { assessJobLocationTrust, formatUtcShortDate, structureJobDescription } from '@/lib/jobDisplay';
import { isCountryCode } from '@/lib/openTo';
import { getViewerCountry, openToWhere } from '@/lib/openToServer';
import { getRequestCurrencyContext } from '@/lib/currencyServer';
import CurrencySync from '@/components/Currency/CurrencySync';
import { JobsPreviewPay } from '@/components/Compensation/CompensationDisplay';
import JobDetailActions from '@/components/JobDetailActions/JobDetailActions';
import ResultsPagination from '@/components/Filters/ResultsPagination';
import { SearchProvider } from '@/components/Filters/SearchContext';
import JobsResultsHeader from '@/components/Filters/JobsResultsHeader';
import ResultsContainer from '@/components/Filters/ResultsContainer';
import JobCard from '../../components/JobCard/JobCard';
import Filters from '../../components/Filters/Filters';
import Sky from '@/components/Sky/Sky';
import styles from './jobs.module.css';

export const metadata: Metadata = {
  title: 'Find Tech & Startup Jobs',
  description:
    'Search live tech and startup jobs by skill, country, work model, experience and disclosed pay, with direct links to the original listing.',
  // Filtered views all point search engines at the main list.
  alternates: { canonical: '/jobs' }
};

export default async function JobsPage({
  searchParams,
}: {
  searchParams: Promise<JobSearchParams>
}) {
  const params = await searchParams;
  const page = getResultsPage(params.page);
  const openCode = typeof params.open === 'string' ? params.open.toUpperCase() : '';
  const where = isCountryCode(openCode) ? { AND: [jobSearchWhere(params), await openToWhere(openCode)] } : jobSearchWhere(params);
  const [{ currency, ratesToInr }, viewerCountry, [count, filteredJobsRaw]] = await Promise.all([
    getRequestCurrencyContext(),
    getViewerCountry(),
    Promise.all([
      prisma.job.count({ where }),
      prisma.job.findMany({
        where,
        orderBy: [{ posted_date: 'desc' }, { job_id: 'asc' }],
        skip: (page - 1) * RESULTS_PER_PAGE,
        take: RESULTS_PER_PAGE,
        select: JOB_LIST_SELECT
      })
    ])
  ]);

  // A bookmarked page can outlive the results it pointed to.
  const lastPage = Math.max(1, Math.ceil(count / RESULTS_PER_PAGE));
  if (page > lastPage) {
    const query = new URLSearchParams();
    for (const [key, value] of Object.entries(params)) {
      if (key !== 'selected' && key !== 'page' && typeof value === 'string') query.set(key, value);
    }
    if (lastPage > 1) query.set('page', String(lastPage));
    redirect(query.size ? `/jobs?${query}` : '/jobs');
  }

  const filteredJobs = filteredJobsRaw.map(j => ({
    ...j,
    posted_date: j.posted_date.toISOString(),
    last_checked: j.last_checked.toISOString(),
    lastSeenAt: j.lastSeenAt?.toISOString() || null
  }));

  const selectedSummary = filteredJobs.find(job => job.job_id === params.selected) ?? filteredJobs[0];
  const selectedDescRow = selectedSummary
    ? await prisma.job.findUnique({
        where: { job_id: selectedSummary.job_id },
        select: { job_description: true }
      })
    : null;
  const selected = selectedSummary
    ? { ...selectedSummary, job_description: selectedDescRow?.job_description ?? null }
    : undefined;
  const detailQuery = new URLSearchParams();
  for (const [key, value] of Object.entries(params)) {
    if (key !== 'selected' && typeof value === 'string') detailQuery.set(key, value);
  }
  const selectedTrust = selected ? assessJobLocationTrust(selected) : null;
  const selectedSections = selected ? structureJobDescription(selected.job_description) : [];
  const selectedBullets = selectedSections.flatMap(s => s.bullets).slice(0, 3);
  const selectedSnippet =
    selectedSections.flatMap(s => s.paragraphs).find(p => p.length > 30)?.slice(0, 220) || null;

  return (
    <Sky title="Find your next job">
    <Suspense fallback={<p>Loading jobs…</p>}>
      <SearchProvider>
        <CurrencySync initialCurrency={currency} ratesToInr={ratesToInr} />
        <div className={styles.pageLayout}>
          <aside className={styles.sidebar}>
            <Filters displayCurrency={currency} ratesToInr={ratesToInr} viewerCountry={viewerCountry} />
          </aside>

          <div className={styles.mainContent}>
            <JobsResultsHeader
              count={count}
              params={params}
              basePath="/jobs"
              showSaveSearch
              displayCurrency={currency}
              ratesToInr={ratesToInr}
            />

            <ResultsContainer>
              {filteredJobs.length === 0 ? (
                <div className={styles.emptyState}>
                  <h2>No jobs match your criteria</h2>
                  <p>Try a shorter keyword or remove a filter.</p>
                  <Link href="/jobs" className={styles.clearLink}>Clear all filters</Link>
                </div>
              ) : (
                <div className={styles.discovery}>
                  <div className={styles.jobList}>
                    {filteredJobs.map(job => {
                      const query = new URLSearchParams(detailQuery);
                      query.set('selected', job.job_id);
                      return (
                        <JobCard
                          key={job.job_id}
                          job={job}
                          detailHref={'/jobs?' + query.toString() + '#job-preview'}
                          displayCurrency={currency}
                          viewerCountry={isCountryCode(openCode) ? openCode : viewerCountry}
                          ratesToInr={ratesToInr}
                        />
                      );
                    })}
                  </div>
                  {selected && selectedTrust && (
                    <aside className={styles.preview} id="job-preview" aria-label="Job preview">
                      <p className={styles.source}>
                        {selected.source_name} · Posted {formatUtcShortDate(selected.posted_date)} · Last seen {formatUtcShortDate(selected.last_checked)}
                      </p>
                      <h2>{selected.job_title}</h2>
                      <p>{selected.company_name} · {selectedTrust.displayLocation}</p>
                      {selectedTrust.eligibilityNote && (
                        <p className={styles.eligibility}>
                          <strong>Eligibility:</strong> {selectedTrust.eligibilityNote}
                        </p>
                      )}
                      <JobsPreviewPay job={selected} displayCurrency={currency} ratesToInr={ratesToInr} />
                      {selectedBullets.length > 0 ? (
                        <ul className={styles.highlights}>
                          {selectedBullets.map((item, idx) => (
                            <li key={idx}>{item}</li>
                          ))}
                        </ul>
                      ) : selectedSnippet ? (
                        <p className={styles.snippet}>
                          {selectedSnippet}{selectedSnippet.length >= 220 ? '…' : ''}
                        </p>
                      ) : null}
                      <JobDetailActions
                        key={selected.job_id}
                        jobId={selected.job_id}
                        companyName={selected.company_name}
                        companyWebsite={selected.company_website}
                        jobTitle={selected.job_title}
                        applicationUrl={selected.application_url}
                        sourceName={selected.source_name}
                      />
                      <Link href={'/jobs/' + encodeURIComponent(selected.job_id)} className={styles.clearLink}>
                        Read the full job description
                      </Link>
                    </aside>
                  )}
                </div>
              )}
              <ResultsPagination path="/jobs" params={params} page={page} totalPages={lastPage} hasMore={page < lastPage} />
            </ResultsContainer>
          </div>
        </div>
      </SearchProvider>
    </Suspense>
    </Sky>
  );
}
