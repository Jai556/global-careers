import type { Metadata } from 'next';
import { unstable_cache } from 'next/cache';
import { notFound } from 'next/navigation';
import { prisma } from '@/lib/prisma';
import {
  getResultsPage,
  JOB_LIST_SELECT,
  jobSearchWhere,
  RESULTS_PER_PAGE,
  SEO_ROLE_LANDINGS,
  type JobSearchParams
} from '@/lib/jobSearch';
import { getRequestCurrencyContext } from '@/lib/currencyServer';
import { getViewerCountry } from '@/lib/openToServer';
import LandingResultsView from '@/components/Seo/LandingResultsView';

export const dynamic = 'force-dynamic';

function findRoleBySlug(slug: string) {
  return SEO_ROLE_LANDINGS.find(r => r.slug === slug.toLowerCase().trim());
}

const getCachedRoleJobs = unstable_cache(
  async (slug: string, page: number) => {
    const role = findRoleBySlug(slug);
    if (!role) return { count: 0, jobs: [] };
    const where = jobSearchWhere(role.filterParams);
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
  ['role-jobs-landing'],
  { revalidate: 300 }
);

export async function generateMetadata({
  params
}: {
  params: Promise<{ slug: string }>;
}): Promise<Metadata> {
  const { slug } = await params;
  const role = findRoleBySlug(slug);
  if (!role) return { title: 'Role Track Not Found' };

  const count = await getCachedRoleJobs(role.slug, 1)
    .then(res => res.count)
    .catch(() => 0);

  return {
    title: role.title,
    description: role.description,
    alternates: { canonical: `/jobs/role/${role.slug}` },
    robots: { index: count > 0, follow: true }
  };
}

export default async function RoleJobsPage({
  params,
  searchParams
}: {
  params: Promise<{ slug: string }>;
  searchParams: Promise<JobSearchParams>;
}) {
  const { slug } = await params;
  const query = await searchParams;
  const role = findRoleBySlug(slug);
  if (!role) notFound();

  const page = getResultsPage(query.page);
  const [{ count, jobs }, { currency, ratesToInr }, viewerCountry] = await Promise.all([
    getCachedRoleJobs(role.slug, page),
    getRequestCurrencyContext(),
    getViewerCountry()
  ]);

  return (
    <LandingResultsView
      heading={role.title}
      description={role.description}
      canonicalPath={`/jobs/role/${role.slug}`}
      filterParams={role.filterParams}
      count={count}
      page={page}
      jobs={jobs}
      searchParamsForPagination={query}
      displayCurrency={currency}
      ratesToInr={ratesToInr}
      viewerCountry={viewerCountry}
    />
  );
}
