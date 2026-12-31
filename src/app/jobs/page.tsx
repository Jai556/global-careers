import { Suspense } from 'react';
import Link from 'next/link';
import { prisma } from '../../lib/prisma';
import {
  getResultsPage,
  JOB_LIST_SELECT,
  jobSearchWhere,
  RESULTS_PER_PAGE,
  type JobSearchParams
} from '@/lib/jobSearch';
import { assessJobLocationTrust, formatUtcShortDate, structureJobDescription } from '@/lib/jobDisplay';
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
import styles from './jobs.module.css';

export default async function JobsPage({
  searchParams,
}: {
  searchParams: Promise<JobSearchParams>
}) {
  const params = await searchParams;
  const page = getResultsPage(params.page);
  const where = jobSearchWhere(params);
  const [{ currency, ratesToInr }, [count, filteredJobsRaw]] = await Promise.all([
    getRequestCurrencyContext(),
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
    <Suspense fallback={<div className="container" style={{ padding: '2rem 1rem' }}>Loading jobs...</div>}>
      <SearchProvider>
        <CurrencySync initialCurrency={currency} ratesToInr={ratesToInr} />
        <div className={`container ${styles.pageLayout}`}>
          <aside className={styles.sidebar}>
            <Filters displayCurrency={currency} ratesToInr={ratesToInr} />
          </aside>

          <main className={styles.mainContent}>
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
                  <p>Try adjusting your keyword search or filter selections.</p>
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
                          ratesToInr={ratesToInr}
                        />
                      );
                    })}
                  </div>
                  {selected && selectedTrust && (
                    <aside className={styles.preview} id="job-preview" aria-label="Job preview">
                      <p className={styles.source}>
                        {selected.source_name} · Posted {formatUtcShortDate(selected.posted_date)} UTC · Last seen {formatUtcShortDate(selected.last_checked)} UTC
                      </p>
                      <h2>{selected.job_title}</h2>
                      <p>{selected.company_name} · {selectedTrust.displayLocation}</p>
                      {selectedTrust.eligibilityNote && (
                        <p
                          style={{
                            fontSize: '0.82rem',
                            color: '#92400e',
                            background: '#fffbeb',
                            border: '1px solid #fde68a',
                            padding: '0.45rem 0.65rem',
                            borderRadius: '6px',
                            margin: '0.5rem 0'
                          }}
                        >
                          <strong>Eligibility:</strong> {selectedTrust.eligibilityNote}
                        </p>
                      )}
                      <JobsPreviewPay job={selected} displayCurrency={currency} ratesToInr={ratesToInr} />
                      {selectedBullets.length > 0 ? (
                        <ul style={{ paddingLeft: '1.1rem', margin: '0.65rem 0', fontSize: '0.86rem', color: '#475569', display: 'grid', gap: '0.3rem' }}>
                          {selectedBullets.map((item, idx) => (
                            <li key={idx}>{item}</li>
                          ))}
                        </ul>
                      ) : selectedSnippet ? (
                        <p style={{ fontSize: '0.86rem', color: '#475569', margin: '0.65rem 0' }}>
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
                        Read full scannable job details →
                      </Link>
                    </aside>
                  )}
                </div>
              )}
              <ResultsPagination path="/jobs" params={params} page={page} hasMore={count > page * RESULTS_PER_PAGE} />
            </ResultsContainer>
          </main>
        </div>
      </SearchProvider>
    </Suspense>
  );
}
