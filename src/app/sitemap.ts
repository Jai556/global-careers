import type { MetadataRoute } from 'next';
import { unstable_cache } from 'next/cache';
import { prisma } from '@/lib/prisma';
import { COUNTRIES } from '@/data/countries';
import { SEO_ROLE_LANDINGS } from '@/lib/jobSearch';

const SITE_URL = (
  process.env.NEXT_PUBLIC_SITE_URL ||
  process.env.BACKEND_API_URL ||
  'https://www.globalcareers.page'
).replace(/\/$/, '');

export const dynamic = 'force-dynamic';

const getCachedSitemapJobs = unstable_cache(
  async () => {
    const recentJobs = await prisma.job.findMany({
      where: { is_expired: false },
      orderBy: { posted_date: 'desc' },
      take: 200,
      select: { job_id: true, last_checked: true }
    });
    return recentJobs.map(job => ({
      job_id: job.job_id,
      lastModified: job.last_checked.toISOString()
    }));
  },
  ['sitemap-recent-jobs'],
  { revalidate: 3600 }
);

export default async function sitemap(): Promise<MetadataRoute.Sitemap> {
  const staticRoutes: MetadataRoute.Sitemap = [
    { url: `${SITE_URL}/`, lastModified: new Date(), changeFrequency: 'daily', priority: 1 },
    { url: `${SITE_URL}/jobs`, lastModified: new Date(), changeFrequency: 'hourly', priority: 0.9 },
    { url: `${SITE_URL}/companies`, lastModified: new Date(), changeFrequency: 'daily', priority: 0.8 },
    { url: `${SITE_URL}/contact`, lastModified: new Date(), changeFrequency: 'monthly', priority: 0.4 },
    { url: `${SITE_URL}/privacy`, lastModified: new Date(), changeFrequency: 'monthly', priority: 0.3 },
    { url: `${SITE_URL}/terms`, lastModified: new Date(), changeFrequency: 'monthly', priority: 0.3 },
  ];

  const countryRoutes: MetadataRoute.Sitemap = COUNTRIES.map(country => ({
    url: `${SITE_URL}/jobs/country/${country.slug}`,
    lastModified: new Date(),
    changeFrequency: 'daily',
    priority: 0.85,
  }));

  const roleRoutes: MetadataRoute.Sitemap = SEO_ROLE_LANDINGS.map(role => ({
    url: `${SITE_URL}/jobs/role/${role.slug}`,
    lastModified: new Date(),
    changeFrequency: 'daily',
    priority: 0.85,
  }));

  try {
    const recentJobs = await getCachedSitemapJobs();

    const jobRoutes: MetadataRoute.Sitemap = recentJobs.map(job => ({
      url: `${SITE_URL}/jobs/${encodeURIComponent(job.job_id)}`,
      lastModified: job.lastModified,
      changeFrequency: 'daily',
      priority: 0.7,
    }));

    return [...staticRoutes, ...countryRoutes, ...roleRoutes, ...jobRoutes];
  } catch {
    return [...staticRoutes, ...countryRoutes, ...roleRoutes];
  }
}
