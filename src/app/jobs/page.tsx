import Link from 'next/link';
import { prisma } from '../../lib/prisma';
import { getResultsPage, jobSearchWhere, RESULTS_PER_PAGE, type JobSearchParams } from '@/lib/jobSearch';
import { formatPayRange, payPeriodLabel } from '@/lib/compensation';
import JobDetailActions from '@/components/JobDetailActions/JobDetailActions';
import ResultsPagination from '@/components/Filters/ResultsPagination';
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
  const [count, filteredJobsRaw] = await Promise.all([
    prisma.job.count({ where }),
    prisma.job.findMany({
      where,
      orderBy: [{ posted_date: 'desc' }, { job_id: 'asc' }],
      skip: (page - 1) * RESULTS_PER_PAGE,
      take: RESULTS_PER_PAGE,
      select: {
        job_id: true, job_title: true, company_name: true, company_website: true,
        company_logo_url: true, country_code: true, country: true, city: true,
        location: true, locationTextOriginal: true, remote_status: true, salary_disclosed: true,
        salary_min: true, salary_max: true, salary_currency: true, salary_period: true,
        salary_inr_min: true, salary_inr_max: true, experience_required: true, skills: true,
        job_type: true, source_name: true, application_url: true, posted_date: true,
        last_checked: true, lastSeenAt: true, visa_sponsorship: true, is_expired: true, is_startup: true
      }
    })
  ]);

  const filteredJobs = filteredJobsRaw.map(j => ({
    ...j,
    posted_date: j.posted_date.toISOString(),
    last_checked: j.last_checked.toISOString(),
    lastSeenAt: j.lastSeenAt?.toISOString() || null
  }));

  const selected = filteredJobs.find(job => job.job_id === params.selected) ?? filteredJobs[0];
  const detailQuery = new URLSearchParams();
  for (const [key, value] of Object.entries(params)) {
    if (key !== 'selected' && typeof value === 'string') detailQuery.set(key, value);
  }
  const selectedPay = selected?.salary_disclosed
    ? formatPayRange(selected.salary_min, selected.salary_max, selected.salary_currency)
    : null;
  const selectedPeriod = payPeriodLabel(selected?.salary_period);

  return (
    <div className={`container ${styles.pageLayout}`}>
      <aside className={styles.sidebar}>
        <Filters />
      </aside>
      
      <main className={styles.mainContent}>
        <div className={styles.resultsHeader}>
          <h1 className={styles.resultsTitle}>
            {count} {count === 1 ? 'Job' : 'Jobs'}{typeof params.company === 'string' ? ' at ' + params.company : ' Found'}
          </h1>
        </div>
        
        {filteredJobs.length === 0 ? (
          <div className={styles.emptyState}>
            <h2>No jobs match your criteria</h2>
            <p>Try adjusting your filters or search terms.</p>
            <Link href="/jobs" className={styles.clearLink}>Clear all filters</Link>
          </div>
        ) : (
          <div className={styles.discovery}>
            <div className={styles.jobList}>
              {filteredJobs.map(job => {
                const query = new URLSearchParams(detailQuery);
                query.set('selected', job.job_id);
                return <JobCard key={job.job_id} job={job} detailHref={'/jobs?' + query.toString() + '#job-preview'} />;
              })}
            </div>
            {selected && <aside className={styles.preview} id="job-preview" aria-label="Job preview">
              <p className={styles.source}>{selected.source_name} · Last seen {new Date(selected.last_checked).toLocaleDateString('en-GB', { timeZone: 'UTC' })}</p>
              <h2>{selected.job_title}</h2>
              <p>{selected.company_name} · {selected.location}</p>
              <p><strong>{selectedPay ?? 'Pay undisclosed'}</strong>{selectedPay && selectedPeriod && ' / ' + selectedPeriod}</p>
              <JobDetailActions
                key={selected.job_id} jobId={selected.job_id} companyName={selected.company_name}
                companyWebsite={selected.company_website} jobTitle={selected.job_title} applicationUrl={selected.application_url}
              />
              <Link href={'/jobs/' + encodeURIComponent(selected.job_id)} className={styles.clearLink}>
                Read full job description
              </Link>
            </aside>}
          </div>
        )}
        <ResultsPagination path="/jobs" params={params} page={page} hasMore={count > page * RESULTS_PER_PAGE} />
      </main>
    </div>
  );
}
