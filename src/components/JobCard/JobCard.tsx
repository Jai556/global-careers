"use client";

import Link from 'next/link';
import { MapPin, Briefcase, Clock, CheckCircle2, ArrowUpRight } from 'lucide-react';
import { Job } from '../../types/job';
import styles from './JobCard.module.css';
import { useUserActivity } from '../../context/UserActivityContext';
import QueueAutoApplyButton from '../AutoApplier/QueueAutoApplyButton';
import CompanyLogo from '../CompanyLogo/CompanyLogo';

interface JobCardProps {
  job: Job;
}

export default function JobCard({ job }: JobCardProps) {
  const { addApplied } = useUserActivity();
  
  // Utility to format salary
  const formatSalary = (min?: number | null, max?: number | null, currency?: string | null) => {
    if (!min && !max) return 'Salary not disclosed';
    const curr = currency === 'USD' ? '$' : currency === 'GBP' ? '£' : currency === 'EUR' ? '€' : currency === 'JPY' ? '¥' : currency === 'AUD' ? 'A$' : '₹';
    
    if (max && max !== min) {
      return `${curr}${min?.toLocaleString('en-US')} – ${curr}${max.toLocaleString('en-US')}`;
    }
    return `${curr}${min?.toLocaleString('en-US')}`;
  };

  // Format INR equivalent
  const formatInr = (min?: number | null, max?: number | null) => {
    if (!min) return null;
    
    // Convert to Lakhs for readability (e.g., 3000000 -> 30L)
    const inrMin = (min / 100000).toFixed(0) + 'L';
    if (max && max !== min) {
      const inrMax = (max / 100000).toFixed(0) + 'L';
      return `₹${inrMin} - ${inrMax}`;
    }
    return `₹${inrMin}`;
  };

  const formattedSalary = formatSalary(job.salary_min, job.salary_max, job.salary_currency);
  const formattedInr = job.salary_currency !== 'INR' ? formatInr(job.salary_inr_min, job.salary_inr_max) : null;
  
  const postedDate = new Date(job.posted_date);
  const now = new Date();
  const diffDays = Math.max(0, Math.floor((now.getTime() - postedDate.getTime()) / (1000 * 3600 * 24)));
  const dateString = diffDays === 0 ? 'Today' : diffDays === 1 ? '1 day ago' : `${diffDays} days ago`;

  const handleApplyClick = () => {
    void addApplied({
      companyName: job.company_name,
      companyDomain: (job.company_website || '').replace(/^https?:\/\//, ''),
      jobId: job.job_id,
      jobTitle: job.job_title,
      applyUrl: job.application_url
    });
  };

  return (
    <div className={styles.card}>
      <div className={styles.header}>
        <div className={styles.titleSection}>
          <Link href={`/jobs/${job.job_id}`} className={styles.titleLink}>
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
          >
            Apply <ArrowUpRight size={16} />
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
          <span>{job.country}, {job.location}</span>
        </div>
        
        <div className={styles.detailItem}>
          <Briefcase size={16} className={styles.icon} />
          <span>{job.experience_required} • {job.job_type.replace('-', ' ')}</span>
        </div>

        <div className={styles.salarySection}>
          <span className={styles.salaryMain}>{formattedSalary}</span>
          {job.salary_period && job.salary_min && <span className={styles.salaryPeriod}>/{job.salary_period === 'annual' ? 'yr' : 'mo'}</span>}
          {formattedInr && <span className={styles.salaryConverted}>(Approx. {formattedInr})</span>}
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
          <span suppressHydrationWarning>Posted {dateString}</span>
        </div>
        <div className={styles.sourceData}>
          <span className={styles.sourceLabel}>Source: {job.source_name}</span>
          
          {job.source_name === 'Remotive' ? (
            <span className={styles.sourceDisclaimer} title="Data may be delayed by up to 24 hours">
              Data delayed up to 24h
            </span>
          ) : (
            <span className={styles.verifiedLabel}>
              <CheckCircle2 size={12} className={styles.verifiedIcon} />
              Verified {new Date(job.last_checked).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', timeZone: 'UTC' })}
            </span>
          )}
        </div>
      </div>
    </div>
  );
}
