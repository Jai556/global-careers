"use client";

import { useState } from 'react';
import Link from 'next/link';
import { MapPin, Briefcase, Clock, CheckCircle2, ArrowUpRight } from 'lucide-react';
import type { Job } from '../../types/job';
import { formatDisclosedCompensation } from '@/lib/compensation';
import { assessJobLocationTrust, formatUtcShortDate } from '@/lib/jobDisplay';
import { trackFunnelStep } from '@/lib/analytics/funnelClient';
import { useEffectiveCurrency } from '@/context/CurrencyContext';
import type { DisplayCurrency } from '@/lib/currency';
import styles from './JobCard.module.css';
import { useUserActivity } from '../../context/UserActivityContext';
import QueueAutoApplyButton from '../AutoApplier/QueueAutoApplyButton';
import CompanyLogo from '../CompanyLogo/CompanyLogo';

interface JobCardProps {
  job: Omit<Job, 'job_description' | 'education_required' | 'language'> & { job_description?: string | null };
  detailHref?: string;
  displayCurrency?: DisplayCurrency;
  ratesToInr?: Record<string, number>;
  /** "orbit" is the open, dark row used on the home page. */
  variant?: 'card' | 'orbit';
}

export default function JobCard({ job, detailHref, displayCurrency, ratesToInr, variant = 'card' }: JobCardProps) {
  const { addApplied } = useUserActivity();
  const [renderNowMs] = useState(() => Date.now());
  const { currency, ratesToInr: activeRates } = useEffectiveCurrency(displayCurrency, ratesToInr);
  const locationTrust = assessJobLocationTrust(job);
  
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
    <div className={variant === 'orbit' ? styles.orbit : styles.card}>
      <div className={styles.header}>
        <div className={styles.titleSection}>
          <Link href={detailHref ?? `/jobs/${job.job_id}`} className={styles.titleLink} prefetch={false}>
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
      </div>

      <div className={styles.detailsGrid}>
        <div className={styles.detailItem}>
          <MapPin size={16} className={styles.icon} />
          <span>{locationTrust.displayLocation}</span>
        </div>
        {locationTrust.eligibilityNote && (
          <div className={styles.eligibilityNote}>
            {locationTrust.eligibilityNote}
          </div>
        )}
        
        <div className={styles.detailItem}>
          <Briefcase size={16} className={styles.icon} />
          <span>{job.experience_required} • {job.job_type.replace('-', ' ')}</span>
        </div>

        <div className={styles.salarySection}>
          <span className={`${styles.salaryMain} ${formattedSalary ? '' : styles.salaryUndisclosed}`}>{formattedSalary || 'Pay undisclosed'}</span>
          {period && formattedSalary && <span className={styles.salaryPeriod}>/ {period}</span>}
          {periodUnverified && formattedSalary && <span className={styles.salaryPeriod}>(period unverified)</span>}
          {formattedEquivalent && <span className={styles.salaryConverted}>(Approx. {formattedEquivalent})</span>}
        </div>
      </div>

      <div className={styles.tagsContainer}>
        {job.skills.map(skill => (
          <span key={skill} className={styles.tag}>{skill}</span>
        ))}
        {job.visa_sponsorship && (
          <span className={`${styles.tag} ${styles.visaTag}`}>Visa Sponsorship</span>
        )}
      </div>

      <div className={styles.footer}>
        <div className={styles.metaData}>
          <Clock size={14} />
          <span suppressHydrationWarning>
            Source posted: {formatUtcShortDate(job.posted_date)} ({dateString})
          </span>
        </div>
        <div className={styles.sourceData}>
          <span className={styles.sourceLabel}>Source: {job.source_name}</span>
          
          {job.source_name === 'Remotive' ? (
            <span className={styles.sourceDisclaimer} title="Data may be delayed by up to 24 hours">
              Last seen: {formatUtcShortDate(job.last_checked)} (up to 24h lag)
            </span>
          ) : (
            <span className={styles.verifiedLabel}>
              <CheckCircle2 size={12} className={styles.verifiedIcon} />
              <span suppressHydrationWarning>{stale ? 'Check source · Last seen ' : 'Last seen '}{formatUtcShortDate(job.last_checked)}</span>
            </span>
          )}
        </div>
      </div>
    </div>
  );
}
