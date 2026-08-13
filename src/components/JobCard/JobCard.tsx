import Link from 'next/link';
import { MapPin, Briefcase, Clock, Building2, CheckCircle2, ArrowUpRight } from 'lucide-react';
import { Job } from '../../types/job';
import styles from './JobCard.module.css';

interface JobCardProps {
  job: Job;
}

export default function JobCard({ job }: JobCardProps) {
  // Format salary
  const formatSalary = (min?: number, max?: number, currency?: string) => {
    if (!min) return 'Salary not disclosed';
    const curr = currency === 'USD' ? '$' : currency === 'GBP' ? '£' : currency === 'EUR' ? '€' : currency === 'JPY' ? '¥' : currency === 'AUD' ? 'A$' : '₹';
    
    if (max && max !== min) {
      return `${curr}${min.toLocaleString()} – ${curr}${max.toLocaleString()}`;
    }
    return `${curr}${min.toLocaleString()}`;
  };

  // Format INR equivalent
  const formatInr = (min?: number, max?: number) => {
    if (!min) return null;
    const formatLakhs = (val: number) => {
      if (val >= 10000000) return `₹${(val / 10000000).toFixed(2)} crore`;
      return `₹${(val / 100000).toFixed(1)} lakh`;
    };
    
    if (max && max !== min) {
      return `${formatLakhs(min)} – ${formatLakhs(max)}`;
    }
    return formatLakhs(min);
  };

  const formattedSalary = formatSalary(job.salary_min, job.salary_max, job.salary_currency);
  const formattedInr = job.salary_currency !== 'INR' ? formatInr(job.salary_inr_min, job.salary_inr_max) : null;
  
  const postedDate = new Date(job.posted_date);
  const now = new Date();
  const diffDays = Math.floor((now.getTime() - postedDate.getTime()) / (1000 * 3600 * 24));
  const dateString = diffDays === 0 ? 'Today' : diffDays === 1 ? '1 day ago' : `${diffDays} days ago`;

  return (
    <div className={styles.card}>
      <div className={styles.header}>
        <div className={styles.titleSection}>
          <Link href={`/jobs/${job.job_id}`} className={styles.titleLink}>
            <h2 className={styles.title}>{job.job_title}</h2>
          </Link>
          <div className={styles.companyInfo}>
            <Building2 size={16} />
            <span className={styles.companyName}>{job.company_name}</span>
          </div>
        </div>
        <div className={styles.applyAction}>
          <a href={job.application_url} target="_blank" rel="noopener noreferrer" className={styles.applyButton}>
            Apply <ArrowUpRight size={16} />
          </a>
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
          {job.salary_period && <span className={styles.salaryPeriod}>/{job.salary_period === 'annual' ? 'yr' : 'mo'}</span>}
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
          <span>Posted {dateString}</span>
        </div>
        <div className={styles.sourceData}>
          <span className={styles.sourceLabel}>Source: {job.source_name}</span>
          <span className={styles.verifiedLabel}>
            <CheckCircle2 size={12} className={styles.verifiedIcon} />
            Verified {new Date(job.last_checked).toLocaleDateString('en-GB', { day: 'numeric', month: 'short' })}
          </span>
          <span className={styles.demoLabel}>Demo listing</span>
        </div>
      </div>
    </div>
  );
}
