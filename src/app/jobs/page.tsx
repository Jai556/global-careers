import Link from 'next/link';
import { prisma } from '../../lib/prisma';
import { scheduleAutoSyncIfDue } from '../../lib/ingestion/autoSync';
import JobCard from '../../components/JobCard/JobCard';
import Filters from '../../components/Filters/Filters';
import styles from './jobs.module.css';

export default async function JobsPage({
  searchParams,
}: {
  searchParams: Promise<{ [key: string]: string | string[] | undefined }>
}) {
  await scheduleAutoSyncIfDue();
  const params = await searchParams;
  
  const country = typeof params.country === 'string' ? params.country : '';
  const remote = typeof params.remote === 'string' ? params.remote.toLowerCase() : '';
  const minSalaryStr = typeof params.minSalary === 'string' ? params.minSalary : '';
  const minSalary = minSalaryStr ? parseInt(minSalaryStr, 10) : 0;
  const skill = typeof params.skill === 'string' ? params.skill.toLowerCase() : '';
  const startup = params.startup === 'true';
  const experience = typeof params.experience === 'string' ? params.experience : '';

  // Build Prisma where clause — exclude expired listings automatically
  const where: any = { is_expired: false };
  
  if (country) where.country = country;
  if (remote) where.remote_status = remote;
  if (minSalary > 0) where.salary_inr_max = { gte: minSalary };
  if (startup) where.is_startup = true;
  if (experience === 'fresher') {
    where.experience_required = { contains: '0 years' };
  } else if (experience === 'experienced') {
    where.experience_required = { not: { contains: '0 years' } };
  }
  
  if (skill) {
    where.OR = [
      { job_title: { contains: skill, mode: 'insensitive' } },
      { company_name: { contains: skill, mode: 'insensitive' } },
      { skills: { has: skill } } // PostgreSQL specific array filter
    ];
  }

  // Fetch jobs from PostgreSQL
  const filteredJobsRaw = await prisma.job.findMany({
    where,
    orderBy: { posted_date: 'desc' }
  });
  
  const filteredJobs = filteredJobsRaw.map(j => ({
    ...j,
    posted_date: j.posted_date.toISOString(),
    last_checked: j.last_checked.toISOString(),
    lastSeenAt: j.lastSeenAt?.toISOString() || null
  }));

  return (
    <div className={`container ${styles.pageLayout}`}>
      <aside className={styles.sidebar}>
        <Filters />
      </aside>
      
      <main className={styles.mainContent}>
        <div className={styles.resultsHeader}>
          <h1 className={styles.resultsTitle}>
            {filteredJobs.length} {filteredJobs.length === 1 ? 'Job' : 'Jobs'} Found
          </h1>
          {skill && <span className={styles.searchPill}>Keyword: {skill}</span>}
          {country && <span className={styles.searchPill}>Country: {country}</span>}
          {startup && <span className={styles.searchPill}>Startups Only</span>}
          {experience === 'fresher' && <span className={styles.searchPill}>Freshers (0 Yrs)</span>}
        </div>
        
        {filteredJobs.length === 0 ? (
          <div className={styles.emptyState}>
            <h2>No jobs match your criteria</h2>
            <p>Try adjusting your filters or search terms.</p>
            <Link href="/jobs" className={styles.clearLink}>Clear all filters</Link>
          </div>
        ) : (
          <div className={styles.jobList}>
            {filteredJobs.map(job => (
              <JobCard key={job.job_id} job={job} />
            ))}
          </div>
        )}
      </main>
    </div>
  );
}
