import Link from 'next/link';
import { MapPin, Briefcase } from 'lucide-react';
import { prisma } from '../../lib/prisma';
import { scheduleAutoSyncIfDue } from '../../lib/ingestion/autoSync';
import styles from './companies.module.css';
import Filters from '../../components/Filters/Filters';
import CompanyLogo from '../../components/CompanyLogo/CompanyLogo';
import TrackCompanyButton from '../../components/Companies/TrackCompanyButton';
import { inferCompanyWebsiteFromNameOrUrl } from '../../lib/companyLogo';

function inferCareerBoardUrl(companyWebsite?: string | null, applyUrl?: string | null): string {
  if (applyUrl) {
    try {
      const parsed = new URL(applyUrl);
      const host = parsed.hostname.toLowerCase();
      const firstSegment = parsed.pathname.split('/').filter(Boolean)[0];
      if (
        (host === 'boards.greenhouse.io' || host === 'job-boards.greenhouse.io' || host === 'jobs.lever.co') &&
        firstSegment
      ) {
        return `https://${host}/${firstSegment}`;
      }
      if (!companyWebsite) {
        return parsed.origin;
      }
    } catch {
      // fall through
    }
  }
  const cleanSite = (companyWebsite || '').trim().replace(/^https?:\/\//, '').replace(/\/+$/, '');
  return cleanSite ? `https://${cleanSite}` : 'https://globalcareers.local';
}

export default async function CompaniesPage({
  searchParams,
}: {
  searchParams: Promise<{ [key: string]: string | string[] | undefined }>
}) {
  await scheduleAutoSyncIfDue();
  const params = await searchParams;
  
  const skill = typeof params.skill === 'string' ? params.skill.toLowerCase() : '';
  const countryParam = typeof params.country === 'string' ? params.country : '';
  const startup = params.startup === 'true';
  const remote = typeof params.remote === 'string' ? params.remote.toLowerCase() : '';
  const experience = typeof params.experience === 'string' ? params.experience : '';
  const minSalaryStr = typeof params.minSalary === 'string' ? params.minSalary : '';
  const minSalary = minSalaryStr ? parseInt(minSalaryStr, 10) : 0;

  // Build Prisma where clause — exclude expired listings so dead companies disappear automatically
  const where: any = { is_expired: false };
  if (skill) {
    where.OR = [
      { company_name: { contains: skill, mode: 'insensitive' } },
      { job_title: { contains: skill, mode: 'insensitive' } },
      { skills: { has: skill } }
    ];
  }
  if (countryParam) where.country = countryParam;
  if (startup) where.is_startup = true;
  if (remote) where.remote_status = remote;
  if (minSalary > 0) where.salary_inr_max = { gte: minSalary };
  if (experience === 'fresher') {
    where.experience_required = { contains: '0 years' };
  } else if (experience === 'experienced') {
    where.experience_required = { not: { contains: '0 years' } };
  }

  // Fetch active jobs from Prisma
  const jobs = await prisma.job.findMany({
    where,
    select: {
      company_name: true,
      company_website: true,
      application_url: true,
      country: true,
      job_title: true,
    }
  });

  // Aggregate jobs into unique companies
  const companiesMap = new Map();
  
  jobs.forEach(job => {
    if (!companiesMap.has(job.company_name)) {
      companiesMap.set(job.company_name, {
        name: job.company_name,
        domain: job.company_website,
        careerBoardUrl: inferCareerBoardUrl(job.company_website, job.application_url),
        jobsCount: 1,
        locations: new Set([job.country]),
        roles: new Set([job.job_title]),
      });
    } else {
      const c = companiesMap.get(job.company_name);
      c.jobsCount += 1;
      c.locations.add(job.country);
      c.roles.add(job.job_title);
    }
  });

  const companies = Array.from(companiesMap.values());

  return (
    <div className={`container ${styles.pageLayout}`}>
      <aside className={styles.sidebar}>
        <Filters />
      </aside>
      
      <main className={styles.mainContent}>
        <div className={styles.resultsHeader}>
          <h1 className={styles.resultsTitle}>
            {companies.length} {companies.length === 1 ? 'Company' : 'Companies'} Hiring Now
          </h1>
        </div>
        
        {companies.length === 0 ? (
          <div className={styles.emptyState}>
            <h2>No companies match your criteria</h2>
            <p>Try adjusting your filters.</p>
          </div>
        ) : (
          <div className={styles.companyGrid}>
            {companies.map(company => (
              <div key={company.name} className={styles.companyCard}>
                <div className={styles.cardHeader}>
                  <CompanyLogo
                    companyName={company.name}
                    companyWebsite={company.domain || inferCompanyWebsiteFromNameOrUrl(company.name, company.careerBoardUrl)}
                    applyUrl={company.careerBoardUrl}
                    size={50}
                    className={styles.companyLogo}
                  />
                  <h3 className={styles.companyName}>{company.name}</h3>
                </div>
                
                <div className={styles.cardBody}>
                  <div className={styles.infoRow}>
                    <MapPin size={16} className={styles.icon} />
                    <span>{Array.from(company.locations).join(', ')}</span>
                  </div>
                  <div className={styles.infoRow}>
                    <Briefcase size={16} className={styles.icon} />
                    <span>{company.jobsCount} Open Positions</span>
                  </div>
                  <div className={styles.rolesList}>
                    {Array.from(company.roles).slice(0, 3).map((role: any) => (
                      <span key={role} className={styles.roleTag}>{role}</span>
                    ))}
                    {company.roles.size > 3 && <span className={styles.roleTag}>+{company.roles.size - 3} more</span>}
                  </div>
                </div>
                
                <div className={styles.cardFooter}>
                  <Link href={`/jobs?skill=${encodeURIComponent(company.name)}`} className={styles.viewJobsBtn}>
                    View Jobs
                  </Link>
                  <TrackCompanyButton
                    companyName={company.name}
                    careerUrl={company.careerBoardUrl}
                  />
                </div>
              </div>
            ))}
          </div>
        )}
      </main>
    </div>
  );
}
