"use client";

import React, { useState } from 'react';
import { openSignInPage } from '@/lib/auth/startSignIn';
import { Bookmark, Check } from 'lucide-react';
import { trackFunnelStep } from '@/lib/analytics/funnelClient';
import { queueJobForUser } from '../../lib/autoApplyClient';
import { useUserActivity } from '../../context/UserActivityContext';

interface QueueAutoApplyButtonProps {
  company: string;
  title: string;
  url: string;
  jobId?: string;
  className: string;
}

export default function QueueAutoApplyButton({
  company,
  title,
  url,
  jobId,
  className
}: QueueAutoApplyButtonProps) {
  const [status, setStatus] = useState<'idle' | 'loading' | 'queued' | 'error'>('idle');
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const { appliedJobs, refreshActivity } = useUserActivity();
  const record = appliedJobs.find(
    item => item.status !== 'FAILED' && ((jobId && item.jobId === jobId) || item.applyUrl === url)
  );
  const applied = Boolean(record && record.status !== 'QUEUED');
  const saved = Boolean(record) || status === 'queued';

  const handleSave = async (e: React.MouseEvent) => {
    e.preventDefault();
    e.stopPropagation();

    if (status === 'loading' || saved) return;
    setStatus('loading');
    setErrorMsg(null);

    const result = await queueJobForUser({
      company,
      title,
      url,
      jobId
    });

    if (result.ok) {
      setStatus('queued');
      trackFunnelStep('save');
      await refreshActivity();
    } else if (result.needsAuth) {
      setStatus('idle');
      openSignInPage();
    } else {
      setStatus('error');
      setErrorMsg(result.error || 'Could not save job right now.');
    }
  };

  return (
    <button
      type="button"
      onClick={handleSave}
      disabled={status === 'loading' || saved}
      title={errorMsg || 'Save this job to your Dashboard Applications tracker'}
      className={className}
      style={saved ? { color: 'var(--ok)', borderColor: 'var(--ok-line)' } : undefined}
    >
      {saved ? <Check size={16} /> : <Bookmark size={16} />}
      {status === 'loading' ? 'Saving…' : applied ? 'Applied' : saved ? 'Saved' : status === 'error' ? 'Try again' : 'Save job'}
    </button>
  );
}
