import Link from 'next/link';
import { notFound } from 'next/navigation';
import { connection } from 'next/server';
import { ArrowLeft, MapPin, Briefcase, GraduationCap, Clock, CheckCircle2, Globe2, AlertTriangle } from 'lucide-react';
import { formatDisclosedCompensation } from '@/lib/compensation';
import { daysSince } from '@/lib/dateUtils';
import {
  assessJobLocationTrust,
  decodeSourceMarkupToText,
  formatUtcShortDate,
  structureJobDescription
} from '@/lib/jobDisplay';
import { prisma } from '../../../lib/prisma';
import styles from './job-detail.module.css';
import ViewTracker from '../../../components/ViewTracker/ViewTracker';
import AIBot from '../../../components/AIBot/AIBot';
import JobDetailActions from '../../../components/JobDetailActions/JobDetailActions';
import CompanyLogo from '../../../components/CompanyLogo/CompanyLogo';
import JobSkillGapBanner from '../../../components/Readiness/JobSkillGapBanner';

export default async function JobDetailPage({
  params
}: {
  params: Promise<{ job_id: string }>
}) {
  await connection();
  const { job_id } = await params;

  const jobRaw = await prisma.job.findUnique({
    where: { job_id }
  });

  if (!jobRaw) {
    notFound();
  }

  const job = {
    ...jobRaw,
    posted_date: jobRaw.posted_date.toISOString(),
    last_checked: jobRaw.last_checked.toISOString(),
    lastSeenAt: jobRaw.lastSeenAt?.toISOString() || null
  };

  const { formattedSalary, formattedInr, periodLabel: period, periodUnverified } = formatDisclosedCompensation(job);
  const stale = daysSince(jobRaw.last_checked) >= 2;
  const postedDate = formatUtcShortDate(job.posted_date);
  const verifiedDate = formatUtcShortDate(job.last_checked);

  const locationTrust = assessJobLocationTrust(job);
  const sections = structureJobDescription(job.job_description);
  const preservedSourceText = decodeSourceMarkupToText(job.job_description);

  return (
    <div className={`container ${styles.detailContainer}`}>
      <ViewTracker job={job} />
      <AIBot job={job} />
      <Link href="/jobs" className={styles.backLink}>
        <ArrowLeft size={16} /> Back to Search
      </Link>

      <div className={styles.contentGrid}>
        <div className={styles.mainColumn}>
          <div className={styles.headerCard}>
            <h1 className={styles.jobTitle}>{job.job_title}</h1>

            <div className={styles.companyRow}>
              <CompanyLogo
                companyName={job.company_name}
                companyWebsite={job.company_website}
                applyUrl={job.application_url}
                storedLogoUrl={job.company_logo_url}
                size={28}
                className={styles.companyLogo}
              />
              <span className={styles.companyName}>{job.company_name}</span>
            </div>

            <div className={styles.locationRow}>
              <MapPin size={18} className={styles.icon} />
              <span>{locationTrust.displayLocation}</span>
              <span className={styles.dot}>•</span>
              <span className={styles.remoteStatus}>{locationTrust.workMode.label}</span>
            </div>

            {(locationTrust.isWorldwideClaimedButRestricted || locationTrust.eligibilityNote || locationTrust.workMode.conflictNote) && (
              <div className={styles.eligibilityAlert} role="note">
                <AlertTriangle size={16} className={styles.eligibilityAlertIcon} />
                <div>
                  <strong>{locationTrust.workMode.conflictNote ? 'Source metadata check' : locationTrust.trustBadge}:</strong>{' '}
                  {locationTrust.eligibilityNote || locationTrust.workMode.conflictNote || 'Verify geographic work-authorization limits on the source page before applying.'}
                </div>
              </div>
            )}

            <div className={styles.scanSummaryGrid} aria-label="Quick role highlights">
              <div className={styles.scanCard}>
                <span className={styles.scanCardLabel}>Location &amp; Eligibility</span>
                <span className={styles.scanCardValue}>{locationTrust.displayLocation}</span>
                <span className={styles.scanCardSub}>{locationTrust.trustBadge}</span>
              </div>
              <div className={styles.scanCard}>
                <span className={styles.scanCardLabel}>Compensation</span>
                <span className={styles.scanCardValue}>
                  {formattedSalary || 'Pay undisclosed'}
                  {period && formattedSalary ? ` / ${period}` : ''}
                </span>
                <span className={styles.scanCardSub}>
                  {periodUnverified
                    ? 'Pay period unverified by source'
                    : formattedInr
                    ? `Approx. ${formattedInr}`
                    : 'Direct employer rate'}
                </span>
              </div>
              <div className={styles.scanCard}>
                <span className={styles.scanCardLabel}>Requirements Snapshot</span>
                <span className={styles.scanCardValue}>{job.experience_required}</span>
                <span className={styles.scanCardSub}>
                  {job.job_type.replace('-', ' ')} · {job.visa_sponsorship ? 'Visa sponsorship noted' : 'Visa policy not stated'}
                </span>
              </div>
            </div>

            <div className={styles.salaryHighlight}>
              <span className={styles.salaryBig}>{formattedSalary || 'Pay undisclosed'}</span>
              {period && formattedSalary && <span className={styles.salaryPeriod}>per {period}</span>}
              {periodUnverified && formattedSalary && <span className={styles.salaryPeriod}>(period unverified by source)</span>}
              {formattedInr && <span className={styles.salaryConverted}>(Approx. {formattedInr})</span>}
            </div>

            <div className={styles.applyWrapper}>
              {job.is_expired ? (
                <p>This listing has closed. <Link href="/jobs">Browse open jobs</Link>.</p>
              ) : (
                <>
                  <JobDetailActions
                    jobId={job.job_id}
                    companyName={job.company_name}
                    companyWebsite={job.company_website}
                    jobTitle={job.job_title}
                    applicationUrl={job.application_url}
                    sourceName={job.source_name}
                    applyButtonClassName={styles.applyButton}
                  />
                  <span className={styles.sourceText}>
                    Clicking Apply opens the external application page hosted by {job.source_name} in a new browser tab. Or click Save Job to bookmark it in your Dashboard.
                  </span>
                </>
              )}
            </div>
          </div>

          <div className={styles.detailsCard}>
            <h2 className={styles.sectionTitle}>Requirements &amp; Role Details</h2>
            <div className={styles.descriptionText}>
              {sections.length > 0 ? (
                sections.map((section, idx) => (
                  <section key={`${section.heading || 'intro'}-${idx}`} className={styles.descriptionSection}>
                    {section.heading && <h3 className={styles.descHeading}>{section.heading}</h3>}
                    {section.paragraphs.map((para, pIdx) => (
                      <p key={pIdx} className={styles.descParagraph}>{para}</p>
                    ))}
                    {section.bullets.length > 0 && (
                      <ul className={styles.descBulletList}>
                        {section.bullets.map((bullet, bIdx) => (
                          <li key={bIdx}>{bullet}</li>
                        ))}
                      </ul>
                    )}
                  </section>
                ))
              ) : (
                <p>{job.job_description}</p>
              )}

              {preservedSourceText && (
                <details className={styles.rawSourceDetails}>
                  <summary className={styles.rawSourceSummary}>View preserved full source text</summary>
                  <pre className={styles.rawSourcePre}>{preservedSourceText}</pre>
                </details>
              )}
            </div>

            <h2 className={styles.sectionTitle}>Extracted Skills &amp; Stack</h2>
            <div className={styles.skillsList}>
              {job.skills.map(skill => (
                <span key={skill} className={styles.skillTag}>{skill}</span>
              ))}
            </div>
            <JobSkillGapBanner jobSkills={job.skills} jobDescription={job.job_description} />
          </div>
        </div>

        <div className={styles.sideColumn}>
          <div className={styles.infoCard}>
            <h3 className={styles.infoCardTitle}>Job Overview</h3>

            <div className={styles.infoItem}>
              <Briefcase size={18} className={styles.infoIcon} />
              <div>
                <span className={styles.infoLabel}>Experience</span>
                <span className={styles.infoValue}>{job.experience_required}</span>
              </div>
            </div>

            <div className={styles.infoItem}>
              <GraduationCap size={18} className={styles.infoIcon} />
              <div>
                <span className={styles.infoLabel}>Education</span>
                <span className={styles.infoValue}>{job.education_required}</span>
              </div>
            </div>

            <div className={styles.infoItem}>
              <Clock size={18} className={styles.infoIcon} />
              <div>
                <span className={styles.infoLabel}>Job Type</span>
                <span className={styles.infoValue}>{job.job_type.replace('-', ' ')}</span>
              </div>
            </div>

            {job.visa_sponsorship && (
              <div className={styles.infoItem}>
                <Globe2 size={18} className={styles.infoIconWarning} />
                <div>
                  <span className={styles.infoLabel}>Visa Sponsorship</span>
                  <span className={styles.infoValueWarning}>Mentioned in source</span>
                </div>
              </div>
            )}
          </div>

          <div className={styles.infoCard}>
            <h3 className={styles.infoCardTitle}>Source Verification</h3>
            <ul style={{ listStyle: 'none', padding: 0, margin: 0, fontSize: '0.9rem', color: 'var(--color-text)' }}>
              <li style={{ marginBottom: '0.5rem' }}><strong>Source:</strong> {job.source_name}</li>
              <li style={{ marginBottom: '0.5rem' }}><strong>Status:</strong> {job.is_expired ? 'Closed' : stale ? 'Check with the employer' : 'Active on last check'}</li>
              <li style={{ marginBottom: '0.5rem' }}><strong>Source posted (UTC):</strong> {postedDate}</li>
              <li style={{ marginBottom: '0.5rem' }}><strong>Last seen on source (UTC):</strong> {verifiedDate}</li>
              {job.source_name === 'Remotive' && (
                <li style={{ marginTop: '0.75rem' }}>
                  <span style={{ color: '#d97706', fontSize: '0.85rem', display: 'block', backgroundColor: 'rgba(245, 158, 11, 0.1)', padding: '0.5rem', borderRadius: '4px' }}>
                    <strong>Disclaimer:</strong> Data may be delayed by up to 24 hours.
                  </span>
                </li>
              )}
            </ul>
            {!job.is_expired && (
              <div style={{ marginTop: '1rem', paddingTop: '1rem', borderTop: '1px solid var(--border-color)' }}>
                <a href={job.application_url} target="_blank" rel="noopener noreferrer" style={{ fontSize: '0.85rem', color: 'var(--color-primary)', textDecoration: 'underline' }}>
                  Open original listing on {job.source_name} (new tab)
                </a>
              </div>
            )}
          </div>

          <div className={styles.metaCard}>
            <div className={styles.metaItem}>
              <span className={styles.metaLabel}>Source posted (UTC)</span>
              <span className={styles.metaValue}>{postedDate}</span>
            </div>
            <div className={styles.metaItem}>
              <span className={styles.metaLabel}>Last seen on source (UTC)</span>
              <span className={styles.metaValueVerified}>
                <CheckCircle2 size={14} /> {verifiedDate}
              </span>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
