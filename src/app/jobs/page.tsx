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
  const visa = params.visa === 'true';
  const salaryDisclosed = params.salaryDisclosed === 'true';
  const experience = typeof params.experience === 'string' ? params.experience : '';

  // Build Prisma where clause — exclude expired listings automatically
  const where: any = { is_expired: false };
  const andConditions: any[] = [];
  
  if (country) where.country = country;
  if (remote) {
    if (remote === 'on-site' || remote === 'onsite') {
      where.remote_status = { in: ['on-site', 'onsite'] };
    } else {
      where.remote_status = remote;
    }
  }
  if (minSalary > 0) where.salary_inr_max = { gte: minSalary };
  if (startup) where.is_startup = true;
  if (visa) where.visa_sponsorship = true;
  if (salaryDisclosed) where.salary_disclosed = true;

  if (experience === 'intern') {
    andConditions.push({
      OR: [
        { job_type: 'internship' },
        { experience_required: { contains: 'intern', mode: 'insensitive' } },
        { job_title: { contains: 'intern', mode: 'insensitive' } }
      ]
    });
  } else if (experience === 'graduate' || experience === 'fresher') {
    andConditions.push({
      OR: [
        { experience_required: { contains: '0 years', mode: 'insensitive' } },
        { experience_required: { contains: '0-1', mode: 'insensitive' } },
        { experience_required: { contains: 'graduate', mode: 'insensitive' } },
        { experience_required: { contains: 'fresher', mode: 'insensitive' } },
        { experience_required: { contains: 'new grad', mode: 'insensitive' } },
        { job_title: { contains: 'graduate', mode: 'insensitive' } },
        { job_title: { contains: 'new grad', mode: 'insensitive' } },
        { job_title: { contains: 'fresher', mode: 'insensitive' } }
      ]
    });
  } else if (experience === 'entry') {
    andConditions.push({
      OR: [
        { experience_required: { contains: '0', mode: 'insensitive' } },
        { experience_required: { contains: '1 year', mode: 'insensitive' } },
        { experience_required: { contains: '0-2', mode: 'insensitive' } },
        { experience_required: { contains: 'entry', mode: 'insensitive' } },
        { experience_required: { contains: 'junior', mode: 'insensitive' } },
        { experience_required: { contains: 'graduate', mode: 'insensitive' } }
      ]
    });
  } else if (experience === 'experienced') {
    where.experience_required = { not: { contains: '0 years' } };
  }
  
  if (skill) {
    andConditions.push({
      OR: [
        { job_title: { contains: skill, mode: 'insensitive' } },
        { company_name: { contains: skill, mode: 'insensitive' } },
        { skills: { has: skill } } // PostgreSQL specific array filter
      ]
    });
  }

  if (andConditions.length > 0) {
    where.AND = andConditions;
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
          {visa && <span className={styles.searchPill}>Visa Sponsorship</span>}
          {salaryDisclosed && <span className={styles.searchPill}>Disclosed Salary</span>}
          {experience === 'intern' && <span className={styles.searchPill}>Intern / Co-Op</span>}
          {experience === 'graduate' && <span className={styles.searchPill}>Graduate / Fresher</span>}
          {experience === 'fresher' && <span className={styles.searchPill}>Freshers (0 Yrs)</span>}
          {experience === 'entry' && <span className={styles.searchPill}>Entry-Level</span>}
          {experience === 'experienced' && <span className={styles.searchPill}>Experienced</span>}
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
