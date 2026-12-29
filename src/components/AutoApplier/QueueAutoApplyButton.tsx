"use client";

import React, { useState } from 'react';
import { signIn } from 'next-auth/react';
import { Bookmark, Check } from 'lucide-react';
import { trackFunnelStep } from '@/lib/analytics/funnelClient';
import { queueJobForUser } from '../../lib/autoApplyClient';
import { useUserActivity } from '../../context/UserActivityContext';

interface QueueAutoApplyButtonProps {
  company: string;
  title: string;
  url: string;
  jobId?: string;
  className?: string;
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
  const { refreshActivity } = useUserActivity();

  const handleSave = async (e: React.MouseEvent) => {
    e.preventDefault();
    e.stopPropagation();

    if (status === 'loading' || status === 'queued') return;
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
      signIn('google');
    } else {
      setStatus('error');
      setErrorMsg(result.error || 'Could not save job right now.');
    }
  };

  return (
    <button
      type="button"
      onClick={handleSave}
      disabled={status === 'loading' || status === 'queued'}
      title={errorMsg || 'Save this job to your Dashboard Applications tracker'}
      className={className}
      style={
        !className
          ? {
              display: 'inline-flex',
              alignItems: 'center',
              gap: '0.35rem',
              padding: '0.5rem 0.9rem',
              borderRadius: '8px',
              border: status === 'queued' ? '1px solid #86efac' : '1px solid #bae6fd',
              background: status === 'queued' ? '#dcfce7' : '#e0f2fe',
              color: status === 'queued' ? '#15803d' : '#0369a1',
              fontWeight: 600,
              fontSize: '0.85rem',
              cursor: status === 'queued' ? 'default' : 'pointer',
              whiteSpace: 'nowrap'
            }
          : status === 'queued'
          ? { background: '#dcfce7', color: '#15803d', borderColor: '#86efac' }
          : undefined
      }
    >
      {status === 'queued' ? <Check size={15} /> : <Bookmark size={15} />}
      {status === 'loading' ? 'Saving...' : status === 'queued' ? 'Saved' : status === 'error' ? 'Try Again' : 'Save Job'}
    </button>
  );
}
