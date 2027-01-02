import { experienceLabel, jobTypeLabel } from '@/lib/jobFacts';
import { listedPayRanges } from '@/lib/ingestion/listedPay';
import { approvedSkills } from '@/lib/skills';
import { cache } from 'react';
import type { Metadata } from 'next';
import Link from 'next/link';
import { notFound } from 'next/navigation';
import { connection } from 'next/server';
import { ArrowLeft, MapPin, AlertTriangle } from 'lucide-react';
import { daysSince } from '@/lib/dateUtils';
import {
  assessJobLocationTrust,
  decodeSourceMarkupToText,
  formatDisplayLocation,
  formatUtcShortDate,
  structureJobDescription
} from '@/lib/jobDisplay';
import CountryPicker from '@/components/Country/CountryPicker';
import { isCountryCode, openToLabel, openToWithNote } from '@/lib/openTo';
import { getViewerCountry } from '@/lib/openToServer';
import { getRequestCurrencyContext } from '@/lib/currencyServer';
import CurrencySync from '@/components/Currency/CurrencySync';
import { JobDetailHighlightPay } from '@/components/Compensation/CompensationDisplay';
import { prisma } from '../../../lib/prisma';
import Sky from '@/components/Sky/Sky';
import styles from './job-detail.module.css';
import ViewTracker from '../../../components/ViewTracker/ViewTracker';
import AIBot from '../../../components/AIBot/AIBot';
import JobDetailActions from '../../../components/JobDetailActions/JobDetailActions';
import CompanyLogo from '../../../components/CompanyLogo/CompanyLogo';
import JobSkillGapBanner from '../../../components/Readiness/JobSkillGapBanner';

/** Shared by the page and its metadata, so the job is read once per request. */
const getJob = cache((job_id: string) => prisma.job.findUnique({ where: { job_id } }));

export async function generateMetadata({ params }: { params: Promise<{ job_id: string }> }): Promise<Metadata> {
  const { job_id } = await params;
  const job = await getJob(job_id);
  if (!job) return { title: 'Job not found', robots: { index: false } };

  const title = `${job.job_title} at ${job.company_name}`;
  const description = `${title}. ${formatDisplayLocation(job)}. See pay, requirements and the original listing.`;
  return {
    title,
    description,
    alternates: { canonical: `/jobs/${encodeURIComponent(job_id)}` },
    openGraph: { title, description },
    twitter: { card: 'summary_large_image', title, description },
    robots: { index: !job.is_expired, follow: true }
  };
}

export default async function JobDetailPage({
  params
}: {
  params: Promise<{ job_id: string }>
}) {
  await connection();
  const { job_id } = await params;

  const [{ currency, ratesToInr }, viewerCountry, jobRaw] = await Promise.all([
    getRequestCurrencyContext(),
    getViewerCountry(),
    getJob(job_id)
  ]);

  if (!jobRaw) {
    notFound();
  }

  const job = {
    ...jobRaw,
    posted_date: jobRaw.posted_date.toISOString(),
    last_checked: jobRaw.last_checked.toISOString(),
    lastSeenAt: jobRaw.lastSeenAt?.toISOString() || null
  };

  const stale = daysSince(jobRaw.last_checked) >= 2;
  const postedDate = formatUtcShortDate(job.posted_date);
  const verifiedDate = formatUtcShortDate(job.last_checked);

  const locationTrust = assessJobLocationTrust(job);
  const sections = structureJobDescription(job.job_description);
  const preservedSourceText = decodeSourceMarkupToText(job.job_description);

  const skills = approvedSkills(job.skills);
  const payRanges = listedPayRanges(job.salaryTextOriginal);

  const facts = [
    ['Experience', experienceLabel(job.experience_required)],
    // Older listings carry "Degree Preferred", which no source ever said.
    ['Education', !job.education_required || job.education_required === 'Degree Preferred' ? 'Not stated' : job.education_required],
    ['Job type', jobTypeLabel(job.job_type)],
    ['Work model', locationTrust.workMode.label],
    ['Eligibility', locationTrust.trustBadge],
    ['Visa sponsorship', job.visa_sponsorship ? 'Mentioned in the listing' : 'Not stated'],
    ['Source', job.source_name],
    ['Status', job.is_expired ? 'Closed' : stale ? 'Check with the employer' : 'Active on last check'],
    ['Posted', postedDate],
    ['Last seen', verifiedDate]
  ].filter(([, value]) => Boolean(value));
  const open = isCountryCode(viewerCountry) ? openToWithNote(job, viewerCountry, locationTrust.eligibilityNote) : null;
  const note = locationTrust.eligibilityNote || locationTrust.workMode.conflictNote;

  return (
    <Sky
      above={
        <Link href="/jobs" className={styles.backLink}>
          <ArrowLeft size={17} /> All jobs
        </Link>
      }
      title={job.job_title}
      intro={
        <>
          <div className={styles.companyRow}>
            <CompanyLogo
              companyName={job.company_name}
              companyWebsite={job.company_website}
              applyUrl={job.application_url}
              storedLogoUrl={job.company_logo_url}
              size={30}
            />
            <strong>{job.company_name}</strong>
            <span className={styles.location}>
              <MapPin size={17} aria-hidden="true" /> {locationTrust.displayLocation}
            </span>
          </div>
          <div className={styles.openTo}>
            {open && (
              <p>
                <strong className={styles[open.status]}>{openToLabel(open.status, viewerCountry)}</strong> {open.reason}
              </p>
            )}
            <CountryPicker value={viewerCountry} label="Your country" />
          </div>
          <JobDetailHighlightPay job={job} displayCurrency={currency} ratesToInr={ratesToInr} styles={styles} />
          {job.salary_disclosed && payRanges.length > 0 && (
            <ul className={styles.payRanges} aria-label="Pay by location">
              {payRanges.map(range => <li key={range}>{range}</li>)}
            </ul>
          )}
          {job.is_expired ? (
            <p className={styles.closed}>This listing has closed. <Link href="/jobs">Browse open jobs</Link></p>
          ) : (
            <JobDetailActions
              jobId={job.job_id}
              companyName={job.company_name}
              companyWebsite={job.company_website}
              jobTitle={job.job_title}
              applicationUrl={job.application_url}
              sourceName={job.source_name}
            />
          )}
        </>
      }
    >
      <CurrencySync initialCurrency={currency} ratesToInr={ratesToInr} />
      <ViewTracker job={job} />

      <div className={styles.contentGrid}>
        <div className={styles.mainColumn}>
          {note && (
            <div className={styles.eligibilityAlert} role="note">
              <AlertTriangle size={17} className={styles.eligibilityAlertIcon} />
              <p>
                <strong>{locationTrust.eligibilityNote ? 'Who can apply' : 'Check the work model'}:</strong> {note}
              </p>
            </div>
          )}

          <div className={styles.descriptionText}>
            {sections.length > 0 ? (
              sections.map((section, idx) => (
                <section key={`${section.heading || 'intro'}-${idx}`}>
                  {section.heading && <h2>{section.heading}</h2>}
                  {section.paragraphs.map((para, pIdx) => (
                    <p key={pIdx}>{para}</p>
                  ))}
                  {section.bullets.length > 0 && (
                    <ul>
                      {section.bullets.map((bullet, bIdx) => (
                        <li key={bIdx}>{bullet}</li>
                      ))}
                    </ul>
                  )}
                </section>
              ))
            ) : (
              <p>The source did not include a description. Open the original listing for the full details.</p>
            )}

            {preservedSourceText && (
              <details className={styles.rawSourceDetails}>
                <summary>Show the original text</summary>
                <pre>{preservedSourceText}</pre>
              </details>
            )}
          </div>
        </div>

        <aside className={styles.sideColumn}>
          <AIBot job={job} />

          <section className={styles.infoCard}>
            <h2>At a glance</h2>
            <dl className={styles.facts}>
              {facts.map(([label, value]) => (
                <div key={label}>
                  <dt>{label}</dt>
                  <dd>{value}</dd>
                </div>
              ))}
            </dl>
            {job.source_name === 'Remotive' && <p className={styles.delay}>Remotive data can be up to 24 hours old.</p>}
          </section>

          {skills.length > 0 && (
            <section className={styles.infoCard}>
              <h2>Skills</h2>
              <div className={styles.skillsList}>
                {skills.map(skill => (
                  <Link key={skill} href={`/jobs?skill=${encodeURIComponent(skill)}`} className={styles.skillTag}>{skill}</Link>
                ))}
              </div>
              <JobSkillGapBanner jobSkills={skills} jobDescription={job.job_description} />
            </section>
          )}
        </aside>
      </div>
    </Sky>
  );
}
