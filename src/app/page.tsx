import Link from 'next/link';
import { unstable_cache } from 'next/cache';
import { Search } from 'lucide-react';
import CountryGrid from '../components/CountryGrid/CountryGrid';
import JobCard from '../components/JobCard/JobCard';
import CurrencySync from '@/components/Currency/CurrencySync';
import { prisma } from '../lib/prisma';
import { JOB_LIST_SELECT, SEO_ROLE_LANDINGS } from '@/lib/jobSearch';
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

export default async function Home() {
  const [{ recentJobs, highPayingJobs }, { currency, ratesToInr }] = await Promise.all([
    getCachedHomeJobs(),
    getRequestCurrencyContext()
  ]);
  const highPayHeading =
    currency === 'INR'
      ? 'High-Paying Roles (₹30 LPA+)'
      : 'High-Paying Disclosed Roles';

  return (
    <div className="container">
      <CurrencySync initialCurrency={currency} ratesToInr={ratesToInr} />
      {/* Hero Section */}
      <section className={styles.hero}>
        <div className={styles.heroContent}>
          <h1 className={styles.heroTitle}>Global &amp; Startup Tech Jobs — Verified in Your Currency</h1>
          <p className={styles.heroSubtitle}>
            Built for software engineers, graduates, and interns worldwide comparing verified remote,
            visa-friendly, and relocation roles — with source-checked location eligibility, automatic local-currency pay conversions, and direct employer apply links.
          </p>

          <div className={styles.searchContainer}>
            <form action="/jobs" className={styles.searchForm}>
              <Search className={styles.searchIcon} size={20} />
              <input
                type="text"
                name="skill"
                placeholder="Job title, skill (e.g. Python, React), or company..."
                className={styles.searchInput}
              />
              <button type="submit" className={styles.searchButton}>
                Search Jobs
              </button>
            </form>
          </div>

          <div className={styles.popularTags}>
            <span>Browse live tracks:</span>
            <Link href="/jobs/role/python-backend-engineer">Python Backend</Link>
            <Link href="/jobs/role/graduate-fresher-software-jobs">Graduate / Fresher</Link>
            <Link href="/jobs/role/visa-sponsorship-tech-jobs">Visa Sponsored</Link>
            <Link href="/jobs/role/startup-software-jobs">Startups</Link>
            <Link href="/jobs/role/remote-software-jobs">Remote Only</Link>
            <Link href="/jobs/country/germany">Germany</Link>
            <Link href="/jobs/country/japan">Japan</Link>
          </div>
        </div>
      </section>

      <CountryGrid />

      <section className={styles.jobSection} aria-label="Explore by role and hiring country">
        <div className={styles.sectionHeader}>
          <h2 className={styles.sectionTitle}>Explore Live Role &amp; Country Tracks</h2>
          <Link href="/jobs" className={styles.viewAll}>All filters →</Link>
        </div>
        <div style={{ display: 'flex', flexWrap: 'wrap', gap: '0.55rem' }}>
          {SEO_ROLE_LANDINGS.map(role => (
            <Link
              key={role.slug}
              href={`/jobs/role/${role.slug}`}
              style={{
                background: '#ffffff',
                border: '1px solid #cbd5e1',
                borderRadius: '999px',
                padding: '0.42rem 0.85rem',
                fontSize: '0.85rem',
                fontWeight: 600,
                color: '#0f172a'
              }}
            >
              {role.title}
            </Link>
          ))}
          {COUNTRIES.map(c => (
            <Link
              key={c.slug}
              href={`/jobs/country/${c.slug}`}
              style={{
                background: '#f8fafc',
                border: '1px solid #cbd5e1',
                borderRadius: '999px',
                padding: '0.42rem 0.85rem',
                fontSize: '0.85rem',
                fontWeight: 500,
                color: '#334155'
              }}
            >
              {c.name} Jobs
            </Link>
          ))}
        </div>
      </section>

      <section className={styles.jobSection}>
        <div className={styles.sectionHeader}>
          <h2 className={styles.sectionTitle}>Recently Added</h2>
          <Link href="/jobs" className={styles.viewAll}>View all →</Link>
        </div>
        <div className={styles.jobList}>
          {recentJobs.map(job => (
            <JobCard
              key={`recent-${job.job_id}`}
              job={job}
              displayCurrency={currency}
              ratesToInr={ratesToInr}
            />
          ))}
        </div>
      </section>

      <section className={styles.jobSection}>
        <div className={styles.sectionHeader}>
          <h2 className={styles.sectionTitle}>{highPayHeading}</h2>
          <Link href="/jobs?minSalary=3000000" className={styles.viewAll}>View all →</Link>
        </div>
        <div className={styles.jobList}>
          {highPayingJobs.map(job => (
            <JobCard
              key={`high-${job.job_id}`}
              job={job}
              displayCurrency={currency}
              ratesToInr={ratesToInr}
            />
          ))}
        </div>
      </section>
    </div>
  );
}
