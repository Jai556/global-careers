import type { Metadata } from 'next';
import { unstable_cache } from 'next/cache';
import { notFound } from 'next/navigation';
import { COUNTRIES } from '@/data/countries';
import { prisma } from '@/lib/prisma';
import { getResultsPage, JOB_LIST_SELECT, jobSearchWhere, RESULTS_PER_PAGE, type JobSearchParams } from '@/lib/jobSearch';
import { getRequestCurrencyContext } from '@/lib/currencyServer';
import LandingResultsView from '@/components/Seo/LandingResultsView';

export const dynamic = 'force-dynamic';

function findCountryBySlug(slug: string) {
  const norm = slug.toLowerCase().trim();
  return COUNTRIES.find(c => c.slug === norm || c.code.toLowerCase() === norm);
}

const getCachedCountryJobs = unstable_cache(
  async (countryName: string, page: number) => {
    const where = jobSearchWhere({ country: countryName });
    const [count, rawJobs] = await Promise.all([
      prisma.job.count({ where }),
      prisma.job.findMany({
        where,
        orderBy: [{ posted_date: 'desc' }, { job_id: 'asc' }],
        skip: (page - 1) * RESULTS_PER_PAGE,
        take: RESULTS_PER_PAGE,
        select: JOB_LIST_SELECT
      })
    ]);
    return {
      count,
      jobs: rawJobs.map(j => ({
        ...j,
        posted_date: j.posted_date.toISOString(),
        last_checked: j.last_checked.toISOString(),
        lastSeenAt: j.lastSeenAt?.toISOString() || null
      }))
    };
  },
  ['country-jobs-landing'],
  { revalidate: 300 }
);

export async function generateMetadata({
  params
}: {
  params: Promise<{ slug: string }>;
}): Promise<Metadata> {
  const { slug } = await params;
  const country = findCountryBySlug(slug);
  if (!country) return { title: 'Country Jobs Not Found' };

  const count = await getCachedCountryJobs(country.name, 1)
    .then(res => res.count)
    .catch(() => 0);

  return {
    title: `${country.name} Tech & Software Jobs`,
    description: `Browse live ${country.name} engineering, graduate, and remote-eligible tech jobs with INR pay comparisons and direct source links.`,
    alternates: { canonical: `/jobs/country/${country.slug}` },
    robots: { index: count > 0, follow: true }
  };
}

export default async function CountryJobsPage({
  params,
  searchParams
}: {
  params: Promise<{ slug: string }>;
  searchParams: Promise<JobSearchParams>;
}) {
  const { slug } = await params;
  const query = await searchParams;
  const country = findCountryBySlug(slug);
  if (!country) notFound();

  const page = getResultsPage(query.page);
  const [{ count, jobs }, { currency, ratesToInr }] = await Promise.all([
    getCachedCountryJobs(country.name, page),
    getRequestCurrencyContext()
  ]);

  return (
    <LandingResultsView
      heading={`${country.name} Tech & Engineering Jobs`}
      description={`Live engineering, startup, and graduate jobs verified for ${country.name}, complete with local-currency pay conversions and direct source application links.`}
      canonicalPath={`/jobs/country/${country.slug}`}
      filterParams={{ country: country.name }}
      count={count}
      page={page}
      jobs={jobs}
      searchParamsForPagination={query}
      displayCurrency={currency}
      ratesToInr={ratesToInr}
    />
  );
}
