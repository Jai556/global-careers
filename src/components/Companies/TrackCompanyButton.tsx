"use client";

import React, { useState } from 'react';
import { useSession, signIn } from 'next-auth/react';
import { Bookmark, Check } from 'lucide-react';
import { useUserActivity } from '../../context/UserActivityContext';

interface TrackCompanyButtonProps {
  companyName: string;
  careerUrl: string;
  className?: string;
}

export default function TrackCompanyButton({
  companyName,
  careerUrl,
  className
}: TrackCompanyButtonProps) {
  const { status: sessionStatus } = useSession();
  const { savedCompanyNames, refreshActivity } = useUserActivity();
  const [saving, setSaving] = useState(false);
  const [justTracked, setJustTracked] = useState(false);

  const alreadyTracked =
    justTracked || savedCompanyNames.includes(companyName.trim().toLowerCase());

  const handleTrack = async () => {
    if (saving || alreadyTracked) return;
    if (sessionStatus !== 'authenticated') {
      signIn('google');
      return;
    }
    setSaving(true);
    try {
      const res = await fetch('/api/user/companies', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          companyName: companyName.trim(),
          careerUrl,
          enabled: true
        })
      });
      if (res.status === 401) {
        signIn('google');
        return;
      }
      if (res.ok) {
        setJustTracked(true);
        await refreshActivity();
      }
    } catch {
      // ignore transient network error
    } finally {
      setSaving(false);
    }
  };

  return (
    <button
      type="button"
      onClick={handleTrack}
      disabled={saving || alreadyTracked}
      className={className}
      title={alreadyTracked ? 'Saved in Dashboard → Saved & Target Companies' : 'Save company to your Dashboard tracker'}
      style={
        !className
          ? {
              flex: '1 1 120px',
              display: 'inline-flex',
              alignItems: 'center',
              justifyContent: 'center',
              gap: '0.35rem',
              padding: '0.7rem 0.85rem',
              borderRadius: '8px',
              border: alreadyTracked ? '1px solid #86efac' : '1px solid #bae6fd',
              background: alreadyTracked ? '#dcfce7' : '#f0f9ff',
              color: alreadyTracked ? '#15803d' : '#0369a1',
              fontWeight: 600,
              fontSize: '0.88rem',
              cursor: alreadyTracked ? 'default' : 'pointer',
              whiteSpace: 'nowrap'
            }
          : undefined
      }
    >
      {alreadyTracked ? <Check size={15} /> : <Bookmark size={15} />}
      {saving ? 'Saving...' : alreadyTracked ? 'Tracked' : 'Track Company'}
    </button>
  );
}
