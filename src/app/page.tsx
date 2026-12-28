import Link from 'next/link';
import { unstable_cache } from 'next/cache';
import { Search } from 'lucide-react';
import CountryGrid from '../components/CountryGrid/CountryGrid';
import JobCard from '../components/JobCard/JobCard';
import { prisma } from '../lib/prisma';
import styles from './page.module.css';

export const dynamic = 'force-dynamic';

const HOME_JOB_LIST_SELECT = {
  job_id: true,
  job_title: true,
  company_name: true,
  company_website: true,
  company_logo_url: true,
  country_code: true,
  country: true,
  city: true,
  location: true,
  locationTextOriginal: true,
  remote_status: true,
  salary_disclosed: true,
  salary_min: true,
  salary_max: true,
  salary_currency: true,
  salary_period: true,
  salary_inr_min: true,
  salary_inr_max: true,
  experience_required: true,
  skills: true,
  job_type: true,
  source_name: true,
  application_url: true,
  posted_date: true,
  last_checked: true,
  lastSeenAt: true,
  visa_sponsorship: true,
  is_expired: true,
  is_startup: true
} as const;

const getCachedHomeJobs = unstable_cache(
  async () => {
    const [recentJobsRaw, highPayingJobsRaw] = await Promise.all([
      prisma.job.findMany({
        where: { is_expired: false },
        orderBy: { posted_date: 'desc' },
        take: 3,
        select: HOME_JOB_LIST_SELECT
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
        select: HOME_JOB_LIST_SELECT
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

export default async function Home() {
  const { recentJobs, highPayingJobs } = await getCachedHomeJobs();

  return (
    <div className="container">
      {/* Hero Section */}
      <section className={styles.hero}>
        <div className={styles.heroContent}>
          <h1 className={styles.heroTitle}>Find Your Next Global Career</h1>
          <p className={styles.heroSubtitle}>
            Discover top-tier roles from the world&apos;s most innovative companies.
            Relocate or work remotely.
          </p>
          
          <div className={styles.searchContainer}>
            <form action="/jobs" className={styles.searchForm}>
              <Search className={styles.searchIcon} size={20} />
              <input 
                type="text" 
                name="skill" 
                placeholder="Job title, skill, or company..." 
                className={styles.searchInput}
              />
              <button type="submit" className={styles.searchButton}>
                Search Jobs
              </button>
            </form>
          </div>
          
          <div className={styles.popularTags}>
            <span>Popular:</span>
            <Link href="/jobs?experience=graduate">Graduate / Fresher</Link>
            <Link href="/jobs?visa=true">Visa Sponsored</Link>
            <Link href="/jobs?startup=true">Startups</Link>
            <Link href="/jobs?remote=remote">Remote</Link>
            <Link href="/jobs?country=Germany">Germany</Link>
            <Link href="/jobs?country=Japan">Japan</Link>
          </div>
        </div>
      </section>



      <CountryGrid />

      <section className={styles.jobSection}>
        <div className={styles.sectionHeader}>
          <h2 className={styles.sectionTitle}>Recently Added</h2>
          <Link href="/jobs" className={styles.viewAll}>View all →</Link>
        </div>
        <div className={styles.jobList}>
          {recentJobs.map(job => (
            <JobCard key={`recent-${job.job_id}`} job={job} />
          ))}
        </div>
      </section>

      <section className={styles.jobSection}>
        <div className={styles.sectionHeader}>
          <h2 className={styles.sectionTitle}>Premium Roles (₹30 LPA+)</h2>
          <Link href="/jobs?minSalary=3000000" className={styles.viewAll}>View all →</Link>
        </div>
        <div className={styles.jobList}>
          {highPayingJobs.map(job => (
            <JobCard key={`high-${job.job_id}`} job={job} />
          ))}
        </div>
      </section>
    </div>
  );
}
