"use client";

import { useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { MapPin, Globe, Briefcase, Clock, CheckCircle2, ArrowUpRight } from 'lucide-react';
import type { Job } from '../../types/job';
import { formatDisclosedCompensation } from '@/lib/compensation';
import { assessJobLocationTrust, formatUtcShortDate } from '@/lib/jobDisplay';
import { experienceLabel, jobTypeLabel } from '@/lib/jobFacts';
import { isCountryCode, openTo, openToLabel } from '@/lib/openTo';
import { approvedSkills } from '@/lib/skills';
import { trackFunnelStep } from '@/lib/analytics/funnelClient';
import { useEffectiveCurrency } from '@/context/CurrencyContext';
import type { DisplayCurrency } from '@/lib/currency';
import styles from './JobCard.module.css';
import { useUserActivity } from '../../context/UserActivityContext';
import QueueAutoApplyButton from '../AutoApplier/QueueAutoApplyButton';
import CompanyLogo from '../CompanyLogo/CompanyLogo';

/** Keep in step with the width where jobs.module.css hides the preview. */
const PREVIEW_HIDDEN = '(max-width: 1240px)';
const MAX_SKILLS = 6;

interface JobCardProps {
  job: Omit<Job, 'job_description' | 'education_required' | 'language'> & { job_description?: string | null };
  detailHref?: string;
  displayCurrency?: DisplayCurrency;
  ratesToInr?: Record<string, number>;
  /** Shows whether people in this country can apply. */
  viewerCountry?: string;
}

export default function JobCard({ job, detailHref, displayCurrency, ratesToInr, viewerCountry }: JobCardProps) {
  const router = useRouter();
  const { addApplied } = useUserActivity();
  const [renderNowMs] = useState(() => Date.now());
  const { currency, ratesToInr: activeRates } = useEffectiveCurrency(displayCurrency, ratesToInr);
  const skills = approvedSkills(job.skills);
  const locationTrust = assessJobLocationTrust(job);
  const openStatus = isCountryCode(viewerCountry) ? openTo(job, viewerCountry) : null;
  
  const {
    formattedSalary,
    formattedEquivalent,
    periodLabel: period,
    periodUnverified
  } = formatDisclosedCompensation(job, currency, activeRates);
  const stale = renderNowMs - new Date(job.last_checked).getTime() > 48 * 3_600_000;

  const postedMs = new Date(job.posted_date).getTime();
  const diffDays = Number.isNaN(postedMs) ? 0 : Math.max(0, Math.floor((renderNowMs - postedMs) / (1000 * 3600 * 24)));
  const dateString = diffDays === 0 ? 'today' : diffDays === 1 ? '1 day ago' : `${diffDays} days ago`;

  const fullPageHref = `/jobs/${encodeURIComponent(job.job_id)}`;
  // The side preview only fits on wide screens, so smaller ones go straight to the job page.
  const openFullPageOnSmallScreens = (event: React.MouseEvent) => {
    if (!detailHref || event.metaKey || event.ctrlKey || event.shiftKey) return;
    if (!window.matchMedia(PREVIEW_HIDDEN).matches) return;
    event.preventDefault();
    router.push(fullPageHref);
  };

  const handleApplyClick = () => {
    trackFunnelStep('apply');
    void addApplied({
      companyName: job.company_name,
      companyDomain: (job.company_website || '').replace(/^https?:\/\//, ''),
      jobId: job.job_id,
      jobTitle: job.job_title,
      applyUrl: job.application_url
    });
  };

  return (
    <article className={styles.row}>
      <div className={styles.grid}>
        <div className={styles.titleSection}>
          <Link href={detailHref ?? fullPageHref} onClick={openFullPageOnSmallScreens} className={styles.titleLink} prefetch={false}>
            <h2 className={styles.title}>{job.job_title}</h2>
          </Link>
          <div className={styles.companyInfo}>
            <CompanyLogo
              companyName={job.company_name}
              companyWebsite={job.company_website}
              applyUrl={job.application_url}
              storedLogoUrl={job.company_logo_url}
              size={22}
              className={styles.companyLogo}
            />
            <span className={styles.companyName}>{job.company_name}</span>
          </div>
          {(skills.length > 0 || job.visa_sponsorship) && <div className={styles.tagsContainer}>
            {skills.slice(0, MAX_SKILLS).map(skill => (
              <span key={skill} className={styles.tag}>{skill}</span>
            ))}
            {skills.length > MAX_SKILLS && (
              <span className={styles.moreSkills} title={skills.slice(MAX_SKILLS).join(', ')}>
                +{skills.length - MAX_SKILLS} more
              </span>
            )}
            {job.visa_sponsorship && (
              <span className={`${styles.tag} ${styles.visaTag}`}>Visa sponsorship</span>
            )}
          </div>}
        </div>
        <div className={styles.applyAction}>
          <a 
            href={job.application_url} 
            target="_blank" 
            rel="noopener noreferrer" 
            className={styles.applyButton}
            onClick={handleApplyClick}
            title={`Opens original listing on ${job.source_name} in a new tab`}
          >
            Apply on source <ArrowUpRight size={16} />
          </a>
          <QueueAutoApplyButton
            company={job.company_name}
            title={job.job_title}
            url={job.application_url}
            jobId={job.job_id}
            className={styles.queueButton}
          />
        </div>

      <div className={styles.detailsGrid}>
        <div className={styles.detailItem}>
          <MapPin size={16} className={styles.icon} />
          <span>{locationTrust.displayLocation}</span>
        </div>
        {openStatus && (
          <div className={`${styles.detailItem} ${styles[openStatus]}`}>
            <Globe size={16} className={styles.icon} />
            <span>{openToLabel(openStatus, viewerCountry!)}</span>
          </div>
        )}
        {locationTrust.eligibilityNote && (
          <div className={styles.eligibilityNote}>
            {locationTrust.eligibilityNote}
          </div>
        )}
        
        <div className={styles.detailItem}>
          <Briefcase size={16} className={styles.icon} />
          <span>{experienceLabel(job.experience_required, 'Experience not stated')} • {jobTypeLabel(job.job_type) === 'Not stated' ? 'Job type not stated' : jobTypeLabel(job.job_type)}</span>
        </div>

        <div className={styles.salarySection}>
          <span className={`${styles.salaryMain} ${formattedSalary ? '' : styles.salaryUndisclosed}`}>{formattedSalary || 'Pay undisclosed'}</span>
          {period && formattedSalary && <span className={styles.salaryPeriod}>/ {period}</span>}
          {periodUnverified && formattedSalary && <span className={styles.salaryPeriod}>(period unverified)</span>}
          {formattedEquivalent && <span className={styles.salaryConverted}>(Approx. {formattedEquivalent})</span>}
        </div>
      </div>
      </div>

      <div className={styles.footer}>
        <div className={styles.metaData}>
          <Clock size={14} />
          <span suppressHydrationWarning>
            Posted {formatUtcShortDate(job.posted_date)} ({dateString})
          </span>
        </div>
          <span>{job.source_name}</span>
          {job.source_name === 'Remotive' ? (
            <span className={styles.sourceDisclaimer} title="Data may be delayed by up to 24 hours">
              Last seen {formatUtcShortDate(job.last_checked)} (up to 24h lag)
            </span>
          ) : (
            <span className={styles.verifiedLabel}>
              <CheckCircle2 size={12} className={styles.verifiedIcon} />
              <span suppressHydrationWarning>{stale ? 'Check source · Last seen ' : 'Last seen '}{formatUtcShortDate(job.last_checked)}</span>
            </span>
          )}
      </div>
    </article>
  );
}
