"use client";

import React from 'react';
import { ArrowUpRight } from 'lucide-react';
import { trackFunnelStep } from '@/lib/analytics/funnelClient';
import { useUserActivity } from '../../context/UserActivityContext';
import QueueAutoApplyButton from '../AutoApplier/QueueAutoApplyButton';

interface JobDetailActionsProps {
  jobId: string;
  companyName: string;
  companyWebsite?: string | null;
  jobTitle: string;
  applicationUrl: string;
  sourceName?: string;
  applyButtonClassName?: string;
}

export default function JobDetailActions({
  jobId,
  companyName,
  companyWebsite,
  jobTitle,
  applicationUrl,
  sourceName,
  applyButtonClassName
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
    <div style={{ display: 'flex', flexDirection: 'column', gap: '0.4rem' }}>
      <div style={{ display: 'flex', gap: '0.75rem', flexWrap: 'wrap', alignItems: 'center' }}>
        <a
          href={applicationUrl}
          target="_blank"
          rel="noopener noreferrer"
          className={applyButtonClassName}
          onClick={handleApplyClick}
          title={`Opens original application page${sourceName ? ` on ${sourceName}` : ''} in a new tab`}
        >
          Apply on original website <ArrowUpRight size={15} style={{ marginLeft: '0.25rem', verticalAlign: 'middle' }} />
        </a>
        <QueueAutoApplyButton
          company={companyName}
          title={jobTitle}
          url={applicationUrl}
          jobId={jobId}
        />
      </div>
      <span style={{ fontSize: '0.78rem', color: '#64748b' }}>
        Opens the employer&apos;s external application page{sourceName ? ` (${sourceName})` : ''} in a new tab.
      </span>
    </div>
  );
}
