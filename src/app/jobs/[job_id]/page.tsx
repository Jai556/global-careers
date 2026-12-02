import Link from 'next/link';
import { notFound } from 'next/navigation';
import { ArrowLeft, Building2, MapPin, Briefcase, GraduationCap, Clock, CheckCircle2, Globe2 } from 'lucide-react';
import { prisma } from '../../../lib/prisma';
import styles from './job-detail.module.css';
import ViewTracker from '../../../components/ViewTracker/ViewTracker';
import AIBot from '../../../components/AIBot/AIBot';
import QueueAutoApplyButton from '../../../components/AutoApplier/QueueAutoApplyButton';
import CompanyLogo from '../../../components/CompanyLogo/CompanyLogo';

export default async function JobDetailPage({
  params
}: {
  params: Promise<{ job_id: string }>
}) {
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

  // Format salary
  const formatSalary = (min?: number | null, max?: number | null, currency?: string | null) => {
    if (!min && !max) return 'Not disclosed';
    
    const curr = currency || 'USD';
    const currencySymbol = curr === 'USD' ? '$' : curr === 'GBP' ? '£' : curr === 'EUR' ? '€' : curr === 'JPY' ? '¥' : curr === 'AUD' ? 'A$' : '₹';

    if (min && max && max !== min) {
      return `${currencySymbol}${min.toLocaleString('en-US')} – ${currencySymbol}${max.toLocaleString('en-US')}`;
    }
    return `${currencySymbol}${(min || max)?.toLocaleString('en-US')}`;
  };

  const formatInr = (min?: number | null, max?: number | null) => {
    if (!min) return null;
    
    // Convert to Lakhs for readability (e.g., 3000000 -> 30L)
    const inrMin = (min / 100000).toFixed(0) + 'L';
    if (max && max !== min) {
      const inrMax = (max / 100000).toFixed(0) + 'L';
      return `₹${inrMin} - ₹${inrMax} INR`;
    }
    return `₹${inrMin} INR`;
  };

  const formattedSalary = formatSalary(job.salary_min, job.salary_max, job.salary_currency);
  const formattedInr = job.salary_currency !== 'INR' ? formatInr(job.salary_inr_min, job.salary_inr_max) : null;
  const postedDate = new Date(job.posted_date).toLocaleDateString('en-GB', { day: 'numeric', month: 'long', year: 'numeric' });
  const verifiedDate = new Date(job.last_checked).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' });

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
              <span>{job.city}, {job.country} ({job.location})</span>
              <span className={styles.dot}>•</span>
              <span className={styles.remoteStatus}>{job.remote_status.charAt(0).toUpperCase() + job.remote_status.slice(1)}</span>
            </div>

            <div className={styles.salaryHighlight}>
              <span className={styles.salaryBig}>{formattedSalary}</span>
              {job.salary_period && job.salary_min && <span className={styles.salaryPeriod}>per {job.salary_period}</span>}
              {formattedInr && <span className={styles.salaryConverted}>(Approx. {formattedInr})</span>}
            </div>

            <div className={styles.applyWrapper}>
              <div style={{ display: 'flex', gap: '0.75rem', flexWrap: 'wrap', alignItems: 'center' }}>
                <a href={job.application_url} target="_blank" rel="noopener noreferrer" className={styles.applyButton}>
                  Apply on original website
                </a>
                <QueueAutoApplyButton
                  company={job.company_name}
                  title={job.job_title}
                  url={job.application_url}
                  jobId={job.job_id}
                />
              </div>
              <span className={styles.sourceText}>Open the application directly on {job.source_name}, or click Save Job to track it in your Dashboard.</span>
            </div>
          </div>

          <div className={styles.detailsCard}>
            <h2 className={styles.sectionTitle}>Job Description</h2>
            <div className={styles.descriptionText}>
              <p>{job.job_description}</p>
            </div>
            
            <h2 className={styles.sectionTitle}>Required Skills</h2>
            <div className={styles.skillsList}>
              {job.skills.map(skill => (
                <span key={skill} className={styles.skillTag}>{skill}</span>
              ))}
            </div>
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
                  <span className={styles.infoValueWarning}>Available</span>
                </div>
              </div>
            )}
          </div>

          <div className={styles.infoCard}>
            <h3 className={styles.infoCardTitle}>Source Information</h3>
            <ul style={{ listStyle: 'none', padding: 0, margin: 0, fontSize: '0.9rem', color: 'var(--color-text)' }}>
              <li style={{ marginBottom: '0.5rem' }}><strong>Source:</strong> {job.source_name}</li>
              <li style={{ marginBottom: '0.5rem' }}><strong>Status:</strong> {job.is_expired ? 'Expired' : 'Active'}</li>
              <li style={{ marginBottom: '0.5rem' }}><strong>Checked:</strong> {new Date(job.last_checked).toLocaleDateString()}</li>
              {job.source_name === 'Remotive' && (
                <li style={{ marginTop: '0.75rem' }}>
                  <span style={{color: '#d97706', fontSize: '0.85rem', display: 'block', backgroundColor: 'rgba(245, 158, 11, 0.1)', padding: '0.5rem', borderRadius: '4px'}}>
                    <strong>Disclaimer:</strong> Data may be delayed by up to 24 hours.
                  </span>
                </li>
              )}
            </ul>
            <div style={{ marginTop: '1rem', paddingTop: '1rem', borderTop: '1px solid var(--border-color)' }}>
              <a href={job.application_url} target="_blank" rel="noopener noreferrer" style={{ fontSize: '0.85rem', color: 'var(--color-primary)', textDecoration: 'underline' }}>
                View original listing on {job.source_name}
              </a>
            </div>
          </div>

          <div className={styles.metaCard}>
            <div className={styles.metaItem}>
              <span className={styles.metaLabel}>Posted Date</span>
              <span className={styles.metaValue}>{postedDate}</span>
            </div>
            <div className={styles.metaItem}>
              <span className={styles.metaLabel}>Last Verified</span>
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
