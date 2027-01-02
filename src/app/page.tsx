import Link from 'next/link';
import { unstable_cache } from 'next/cache';
import type { Prisma } from '@prisma/client';
import { ArrowUpRight, Search } from 'lucide-react';
import OrbitGlobe, { type OrbitPin } from '@/components/Orbit/OrbitGlobe';
import Destinations from '@/components/Orbit/Destinations';
import { locateJob } from '@/components/Orbit/places';
import JobCard from '../components/JobCard/JobCard';
import CurrencySync from '@/components/Currency/CurrencySync';
import { prisma } from '../lib/prisma';
import { JOB_LIST_SELECT, SEO_ROLE_LANDINGS } from '@/lib/jobSearch';
import { getViewerCountry } from '@/lib/openToServer';
import { getRequestCurrencyContext } from '@/lib/currencyServer';
import { COUNTRIES } from '@/data/countries';
import styles from './page.module.css';

export const dynamic = 'force-dynamic';

const getCachedHomeJobs = unstable_cache(
  async () => {
    const [recentJobsRaw, highPayingJobsRaw] = await Promise.all([
      prisma.job.findMany({
        where: { is_expired: false },
        orderBy: { posted_date: 'desc' },
        take: 3,
        select: JOB_LIST_SELECT
      }),
      prisma.job.findMany({
        where: {
          is_expired: false,
          salary_disclosed: true,
          salary_inr_max: { not: null },
          salary_period: { in: ['annual', 'year', 'yearly'] }
        },
        orderBy: [{ salary_inr_max: 'desc' }, { job_id: 'asc' }],
        take: 3,
        select: JOB_LIST_SELECT
      })
    ]);

    const serialize = (rows: typeof recentJobsRaw) =>
      rows.map(j => ({
        ...j,
        posted_date: j.posted_date.toISOString(),
        last_checked: j.last_checked.toISOString(),
        lastSeenAt: j.lastSeenAt?.toISOString() || null
      }));

    return {
      recentJobs: serialize(recentJobsRaw),
      highPayingJobs: serialize(highPayingJobsRaw)
    };
  },
  ['home-featured-jobs'],
  { revalidate: 300 }
);

const PIN_SELECT = {
  job_id: true,
  job_title: true,
  company_name: true,
  country: true,
  city: true,
  salary_disclosed: true,
  salary_min: true,
  salary_max: true,
  salary_currency: true,
  salary_period: true,
  salary_inr_min: true,
  salary_inr_max: true
} as const satisfies Prisma.JobSelect;

type PinJob = Prisma.JobGetPayload<{ select: typeof PIN_SELECT }>;

/** The newest engineering role in each country, for the globe. */
const getCachedCountryJobs = unstable_cache(
  async () => {
    const rows = await Promise.all(
      COUNTRIES.map(({ name }) =>
        prisma.job.findFirst({
          where: {
            is_expired: false,
            country: name,
            OR: [
              { job_title: { contains: 'engineer', mode: 'insensitive' } },
              { job_title: { contains: 'developer', mode: 'insensitive' } }
            ]
          },
          orderBy: { posted_date: 'desc' },
          select: PIN_SELECT
        })
      )
    );
    return rows.filter((row): row is PinJob => row !== null);
  },
  ['home-globe-jobs'],
  { revalidate: 900 }
);

/** One pin per position, so jobs in the same city never stack on top of each other. */
function buildPins(jobs: PinJob[]): OrbitPin[] {
  const pins = new Map<string, OrbitPin>();
  for (const job of jobs) {
    const country = COUNTRIES.find(c => c.name === job.country);
    const spot = country ? locateJob(job.city, country) : null;
    if (!spot || pins.has(spot.at.join())) continue;
    pins.set(spot.at.join(), {
      id: job.job_id,
      title: job.job_title,
      company: job.company_name,
      place: spot.place,
      at: spot.at,
      pay: {
        salary_disclosed: job.salary_disclosed,
        salary_min: job.salary_min,
        salary_max: job.salary_max,
        salary_currency: job.salary_currency,
        salary_period: job.salary_period,
        salary_inr_min: job.salary_inr_min,
        salary_inr_max: job.salary_inr_max
      }
    });
  }
  return [...pins.values()];
}

export default async function Home() {
  const [{ recentJobs, highPayingJobs }, countryJobs, { currency, ratesToInr }, viewerCountry] = await Promise.all([
    getCachedHomeJobs(),
    // The globe still works without pins, so a failed lookup must not take the page down.
    getCachedCountryJobs().catch(() => []),
    getRequestCurrencyContext(),
    getViewerCountry()
  ]);
  const pins = buildPins([...highPayingJobs, ...countryJobs]);
  const highPayHeading =
    currency === 'INR'
      ? 'High-paying roles (₹30 LPA+)'
      : 'High-paying disclosed roles';

  return (
    <div>
      <CurrencySync initialCurrency={currency} ratesToInr={ratesToInr} />

      <section className={styles.hero}>
        <OrbitGlobe pins={pins} displayCurrency={currency} ratesToInr={ratesToInr} />
        <div className={styles.heroContent}>
          <h1>Work anywhere on Earth.</h1>
          <p>
            Source-checked tech and startup jobs in {COUNTRIES.length} countries, with disclosed pay shown in your currency.
          </p>
          <form action="/jobs" className={styles.search}>
            <Search size={20} aria-hidden="true" />
            <input type="text" name="skill" aria-label="Search jobs" placeholder="Job title, skill or company" />
            <button type="submit">Search</button>
          </form>
        </div>
      </section>

      <section className={styles.band}>
        <div className={styles.heading}>
          <h2>Recently added</h2>
          <Link href="/jobs">View all jobs</Link>
        </div>
        {recentJobs.map(job => (
          <JobCard key={`recent-${job.job_id}`} job={job} displayCurrency={currency} ratesToInr={ratesToInr} viewerCountry={viewerCountry} />
        ))}
      </section>

      <section className={styles.band}>
        <div className={styles.heading}>
          <h2>{highPayHeading}</h2>
          <Link href="/jobs?minSalary=3000000">View all high-paying</Link>
        </div>
        {highPayingJobs.map(job => (
          <JobCard key={`high-${job.job_id}`} job={job} displayCurrency={currency} ratesToInr={ratesToInr} viewerCountry={viewerCountry} />
        ))}
      </section>

      <div className={styles.horizon}>
        <section className={styles.band}>
          <div className={styles.heading}>
            <h2>Where do you want to work?</h2>
          </div>
          <Destinations />
        </section>

        <section className={styles.band}>
          <div className={styles.heading}>
            <h2>Browse by role</h2>
            <Link href="/jobs">All filters</Link>
          </div>
          <ul className={styles.roles}>
            {SEO_ROLE_LANDINGS.map(role => (
              <li key={role.slug}>
                <Link href={`/jobs/role/${role.slug}`}>
                  {role.title}
                  <ArrowUpRight size={24} aria-hidden="true" />
                </Link>
              </li>
            ))}
            <li>
              <Link href="/jobs?startup=true">
                High-Growth Startups
                <ArrowUpRight size={24} aria-hidden="true" />
              </Link>
            </li>
            <li>
              <Link href="/companies">
                Companies hiring now
                <ArrowUpRight size={24} aria-hidden="true" />
              </Link>
            </li>
          </ul>
        </section>
      </div>
    </div>
  );
}
