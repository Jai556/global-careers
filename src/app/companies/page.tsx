import { Suspense } from 'react';
import Link from 'next/link';
import { MapPin, Briefcase } from 'lucide-react';
import { prisma } from '../../lib/prisma';
import { getResultsPage, jobSearchWhere, RESULTS_PER_PAGE, type JobSearchParams } from '@/lib/jobSearch';
import { formatDisplayLocation } from '@/lib/jobDisplay';
import ResultsPagination from '@/components/Filters/ResultsPagination';
import { SearchProvider } from '@/components/Filters/SearchContext';
import JobsResultsHeader from '@/components/Filters/JobsResultsHeader';
import ResultsContainer from '@/components/Filters/ResultsContainer';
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
        ['boards.greenhouse.io', 'job-boards.greenhouse.io', 'jobs.lever.co', 'jobs.eu.lever.co', 'jobs.ashbyhq.com'].includes(host) &&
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
  searchParams: Promise<JobSearchParams>
}) {
  const params = await searchParams;
  const page = getResultsPage(params.page);
  const groups = await prisma.job.groupBy({
    by: ['company_name'],
    where: jobSearchWhere(params),
    _count: { _all: true },
    _min: { company_website: true, application_url: true, country: true, job_title: true },
    orderBy: { company_name: 'asc' },
    skip: (page - 1) * RESULTS_PER_PAGE,
    take: RESULTS_PER_PAGE + 1
  });
  const companies = groups.slice(0, RESULTS_PER_PAGE).map(group => {
    const rawCountry = group._min.country;
    const displayCountry =
      rawCountry === 'Worldwide'
        ? 'Global / Remote (verify role eligibility)'
        : formatDisplayLocation({ country: rawCountry });

    return {
      name: group.company_name,
      domain: group._min.company_website,
      careerBoardUrl: inferCareerBoardUrl(group._min.company_website, group._min.application_url),
      jobsCount: group._count._all,
      country: displayCountry,
      exampleRole: group._min.job_title
    };
  });

  return (
    <Suspense fallback={<div className="container" style={{ padding: '2rem 1rem' }}>Loading companies...</div>}>
      <SearchProvider>
        <div className={`container ${styles.pageLayout}`}>
          <aside className={styles.sidebar}>
            <Filters />
          </aside>

          <main className={styles.mainContent}>
            <JobsResultsHeader
              count={companies.length}
              titleOverride="Companies Hiring Now"
              params={params}
              basePath="/companies"
            />

            <ResultsContainer>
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
                          <span>{company.country}</span>
                        </div>
                        <div className={styles.infoRow}>
                          <Briefcase size={16} className={styles.icon} />
                          <span>{company.jobsCount} Open Positions</span>
                        </div>
                        <div className={styles.rolesList}>
                          {company.exampleRole && <span className={styles.roleTag}>{company.exampleRole}</span>}
                        </div>
                      </div>

                      <div className={styles.cardFooter}>
                        <Link href={{ pathname: '/jobs', query: { ...params, page: undefined, selected: undefined, company: company.name } }} className={styles.viewJobsBtn}>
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
              <ResultsPagination path="/companies" params={params} page={page} hasMore={groups.length > RESULTS_PER_PAGE} />
            </ResultsContainer>
          </main>
        </div>
      </SearchProvider>
    </Suspense>
  );
}
