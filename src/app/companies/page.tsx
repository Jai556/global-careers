import { COMPANY_NOT_STATED } from '@/lib/jobFacts';
import type { Metadata } from 'next';
import { Suspense } from 'react';
import Link from 'next/link';
import { prisma } from '../../lib/prisma';
import { getResultsPage, jobSearchWhere, RESULTS_PER_PAGE, type JobSearchParams } from '@/lib/jobSearch';
import { formatDisplayLocation } from '@/lib/jobDisplay';
import ResultsPagination from '@/components/Filters/ResultsPagination';
import { SearchProvider } from '@/components/Filters/SearchContext';
import JobsResultsHeader from '@/components/Filters/JobsResultsHeader';
import ResultsContainer from '@/components/Filters/ResultsContainer';
import listStyles from '../jobs/jobs.module.css';
import styles from './companies.module.css';
import Filters from '../../components/Filters/Filters';
import CompanyLogo from '../../components/CompanyLogo/CompanyLogo';
import TrackCompanyButton from '../../components/Companies/TrackCompanyButton';
import Sky from '@/components/Sky/Sky';
import { SITE_URL } from '@/lib/siteUrl';
import { inferCompanyWebsiteFromNameOrUrl, isSharedJobHost } from '../../lib/companyLogo';

export const metadata: Metadata = {
  title: 'Companies Hiring Now',
  description: 'Browse tech companies and startups with open jobs, see where they hire, and track the ones you like.',
  alternates: { canonical: '/companies' }
};

/** Always unique to the company, because tracked companies are stored by this address. */
function inferCareerBoardUrl(companyName: string, companyWebsite?: string | null, applyUrl?: string | null): string {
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
      if (!companyWebsite && !isSharedJobHost(host)) {
        return parsed.origin;
      }
    } catch {
      // fall through
    }
  }
  const cleanSite = (companyWebsite || '').trim().replace(/^https?:\/\//, '').replace(/\/+$/, '');
  return cleanSite ? `https://${cleanSite}` : `${SITE_URL}/jobs?company=${encodeURIComponent(companyName)}`;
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
    where: { AND: [jobSearchWhere(params), { company_name: { notIn: [COMPANY_NOT_STATED, 'Unknown Company'] } }] },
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
      careerBoardUrl: inferCareerBoardUrl(group.company_name, group._min.company_website, group._min.application_url),
      jobsCount: group._count._all,
      country: displayCountry,
      exampleRole: group._min.job_title
    };
  });

  return (
    <Sky title="Companies hiring now">
    <Suspense fallback={<p>Loading companies…</p>}>
      <SearchProvider>
        <div className={listStyles.pageLayout}>
          <aside className={listStyles.sidebar}>
            <Filters />
          </aside>

          <div className={listStyles.mainContent}>
            <JobsResultsHeader
              count={companies.length}
              titleOverride="All companies, A to Z"
              params={params}
              basePath="/companies"
            />

            <ResultsContainer>
              {companies.length === 0 ? (
                <div className={listStyles.emptyState}>
                  <h2>{page > 1 ? 'There are no more companies' : 'No companies match'}</h2>
                  {page > 1 ? (
                    <Link href={{ pathname: '/companies', query: { ...params, page: undefined } }} className={listStyles.clearLink}>
                      Back to the first page
                    </Link>
                  ) : (
                    <p>Try a shorter keyword or remove a filter.</p>
                  )}
                </div>
              ) : (
                <ul className={styles.list}>
                  {companies.map(company => {
                    const jobsHref = { pathname: '/jobs', query: { ...params, page: undefined, selected: undefined, company: company.name } };
                    return (
                      <li key={company.name} className={styles.company}>
                        <CompanyLogo
                          companyName={company.name}
                          companyWebsite={company.domain || inferCompanyWebsiteFromNameOrUrl(company.name, company.careerBoardUrl)}
                          size={48}
                        />
                        <div className={styles.about}>
                          <h3><Link href={jobsHref}>{company.name}</Link></h3>
                          {company.exampleRole && <p>{company.exampleRole}</p>}
                          <p className={styles.place}>{company.country}</p>
                        </div>
                        <Link href={jobsHref} className={styles.jobs}>
                          <strong>{company.jobsCount}</strong> {company.jobsCount === 1 ? 'open job' : 'open jobs'}
                        </Link>
                        <TrackCompanyButton companyName={company.name} careerUrl={company.careerBoardUrl} className={styles.track} />
                      </li>
                    );
                  })}
                </ul>
              )}
              <ResultsPagination path="/companies" params={params} page={page} hasMore={groups.length > RESULTS_PER_PAGE} />
            </ResultsContainer>
          </div>
        </div>
      </SearchProvider>
    </Suspense>
    </Sky>
  );
}
