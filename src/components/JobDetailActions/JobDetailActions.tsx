"use client";

import React from 'react';
import { ArrowUpRight } from 'lucide-react';
import { trackFunnelStep } from '@/lib/analytics/funnelClient';
import { useUserActivity } from '../../context/UserActivityContext';
import QueueAutoApplyButton from '../AutoApplier/QueueAutoApplyButton';
import ShareJobButton from '../Share/ShareJobButton';
import styles from './JobDetailActions.module.css';

interface JobDetailActionsProps {
  jobId: string;
  companyName: string;
  companyWebsite?: string | null;
  jobTitle: string;
  applicationUrl: string;
  sourceName?: string;
}

export default function JobDetailActions({
  jobId,
  companyName,
  companyWebsite,
  jobTitle,
  applicationUrl,
  sourceName
}: JobDetailActionsProps) {
  const { addApplied } = useUserActivity();

  const handleApplyClick = () => {
    trackFunnelStep('apply');
    void addApplied({
      companyName,
      companyDomain: (companyWebsite || '').replace(/^https?:\/\//, ''),
      jobId,
      jobTitle,
      applyUrl: applicationUrl
    });
  };

  return (
    <div className={styles.actions}>
      <a
        href={applicationUrl}
        target="_blank"
        rel="noopener noreferrer"
        className="solid-btn"
        onClick={handleApplyClick}
        title={`Opens the original listing${sourceName ? ` on ${sourceName}` : ''} in a new tab`}
      >
        Apply on source <ArrowUpRight size={18} aria-hidden="true" />
      </a>
      <QueueAutoApplyButton company={companyName} title={jobTitle} url={applicationUrl} jobId={jobId} className={styles.save} />
      <ShareJobButton jobId={jobId} jobTitle={jobTitle} companyName={companyName} className={styles.save} />
    </div>
  );
}
