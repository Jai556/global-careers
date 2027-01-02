"use client";

import React, { useState } from 'react';
import { useSession } from 'next-auth/react';
import { openSignInPage } from '@/lib/auth/startSignIn';
import { Bookmark, Check } from 'lucide-react';
import { useUserActivity } from '../../context/UserActivityContext';

interface TrackCompanyButtonProps {
  companyName: string;
  careerUrl: string;
  className: string;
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
  const [failed, setFailed] = useState(false);

  const alreadyTracked =
    justTracked || savedCompanyNames.includes(companyName.trim().toLowerCase());

  const handleTrack = async () => {
    if (saving || alreadyTracked) return;
    if (sessionStatus !== 'authenticated') {
      openSignInPage();
      return;
    }
    setSaving(true);
    setFailed(false);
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
        openSignInPage();
        return;
      }
      if (res.ok) {
        setJustTracked(true);
        await refreshActivity();
      } else {
        setFailed(true);
      }
    } catch {
      setFailed(true);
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
      aria-label={`${alreadyTracked ? 'Tracking' : failed ? 'Could not save, try again:' : 'Track'} ${companyName}`}
      title={failed ? 'Could not save this company. Try again.' : undefined}
    >
      {alreadyTracked ? <Check size={15} /> : <Bookmark size={15} />}
      {saving ? 'Saving…' : alreadyTracked ? 'Tracked' : failed ? 'Try again' : 'Track'}
    </button>
  );
}
