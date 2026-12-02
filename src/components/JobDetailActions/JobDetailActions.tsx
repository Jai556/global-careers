"use client";

import React from 'react';
import { useUserActivity } from '../../context/UserActivityContext';
import QueueAutoApplyButton from '../AutoApplier/QueueAutoApplyButton';

interface JobDetailActionsProps {
  jobId: string;
  companyName: string;
  companyWebsite?: string | null;
  jobTitle: string;
  applicationUrl: string;
  applyButtonClassName?: string;
}

export default function JobDetailActions({
  jobId,
  companyName,
  companyWebsite,
  jobTitle,
  applicationUrl,
  applyButtonClassName
}: JobDetailActionsProps) {
  const { addApplied } = useUserActivity();

  const handleApplyClick = () => {
    void addApplied({
      companyName,
      companyDomain: (companyWebsite || '').replace(/^https?:\/\//, ''),
      jobId,
      jobTitle,
      applyUrl: applicationUrl
    });
  };

  return (
    <div style={{ display: 'flex', gap: '0.75rem', flexWrap: 'wrap', alignItems: 'center' }}>
      <a
        href={applicationUrl}
        target="_blank"
        rel="noopener noreferrer"
        className={applyButtonClassName}
        onClick={handleApplyClick}
      >
        Apply on original website
      </a>
      <QueueAutoApplyButton
        company={companyName}
        title={jobTitle}
        url={applicationUrl}
        jobId={jobId}
      />
    </div>
  );
}
