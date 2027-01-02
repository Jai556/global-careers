"use client";

import { useEffect } from 'react';
import { trackFunnelStep } from '@/lib/analytics/funnelClient';
import { useUserActivity } from '../../context/UserActivityContext';
import { Job } from '../../types/job';

export default function ViewTracker({ job }: { job: Job }) {
  const { addViewed, activityReady } = useUserActivity();

  useEffect(() => {
    trackFunnelStep('detail', job.job_id);
  }, [job.job_id]);

  useEffect(() => {
    if (!activityReady) return;
    addViewed({
      companyName: job.company_name,
      companyDomain: job.company_website?.replace(/^https?:\/\//, '') || '',
      jobId: job.job_id,
      jobTitle: job.job_title,
      applyUrl: job.application_url
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [job.job_id, activityReady]);

  return null;
}
