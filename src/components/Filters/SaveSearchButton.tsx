"use client";

import React, { useState } from 'react';
import { useSearchParams } from 'next/navigation';
import { BookmarkPlus, Check } from 'lucide-react';
import { buildActiveFilterChips, type JobSearchParams } from '@/lib/jobSearch';
import { trackFunnelStep } from '@/lib/analytics/funnelClient';
import { useSearchNavigation } from './SearchContext';
import styles from './JobsResultsHeader.module.css';

const ALLOWED_KEYS = [
  'skill',
  'country',
  'remote',
  'minSalary',
  'minStipend',
  'experience',
  'startup',
  'tech',
  'visa',
  'salaryDisclosed',
  'company',
  'open'
] as const;

const GUEST_STORAGE_KEY = 'savedSearches_guest';

export default function SaveSearchButton({
  onSavedOpenPanel
}: {
  onSavedOpenPanel?: () => void;
}) {
  const searchParams = useSearchParams();
  const searchNav = useSearchNavigation();
  const [status, setStatus] = useState<'idle' | 'saving' | 'saved_account' | 'saved_guest' | 'error'>('idle');
  const [message, setMessage] = useState<string | null>(null);

  // A new search has not been saved yet, so the button starts again.
  const searchKey = searchParams.toString();
  const [savedKey, setSavedKey] = useState(searchKey);
  if (savedKey !== searchKey) {
    setSavedKey(searchKey);
    setStatus('idle');
    setMessage(null);
  }

  const collectQueryParams = (): Record<string, string> => {
    const queryParams: Record<string, string> = {};
    for (const key of ALLOWED_KEYS) {
      const val = key === 'skill' && searchNav ? searchNav.draftSkill.trim() : (searchParams.get(key) || '').trim();
      if (val) queryParams[key] = val.slice(0, 120);
    }
    return queryParams;
  };

  const handleSaveSearch = async () => {
    if (status === 'saving') return;
    setStatus('saving');
    setMessage(null);

    const queryParams = collectQueryParams();
    const chips = buildActiveFilterChips(queryParams as JobSearchParams);
    const derivedName =
      chips.length > 0 ? chips.map(c => c.valueLabel).join(' · ').slice(0, 80) : 'All Open Global Roles';

    try {
      const res = await fetch('/api/user/saved-searches', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          name: derivedName,
          queryParams,
          alertsEnabled: false
        })
      });

      if (res.status === 401) {
        saveToGuestStorage(derivedName, queryParams);
        trackFunnelStep('save');
        setStatus('saved_guest');
        setMessage('Saved in this browser (alerts off)');
        return;
      }

      const data = await res.json().catch(() => ({}));
      if (res.ok && data?.persisted !== false) {
        trackFunnelStep('save');
        setStatus('saved_account');
        setMessage('Saved to your account (alerts off)');
        return;
      }

      if (!res.ok) {
        setStatus('error');
        setMessage(typeof data?.error === 'string' ? data.error : 'Could not save search');
        return;
      }

      saveToGuestStorage(derivedName, queryParams);
      trackFunnelStep('save');
      setStatus('saved_guest');
      setMessage('Saved in this browser (alerts off)');
    } catch {
      setStatus('error');
      setMessage('Could not save search');
    }
  };

  const isSaved = status === 'saved_account' || status === 'saved_guest';

  return (
    <>
      <button
        type="button"
        onClick={handleSaveSearch}
        disabled={status === 'saving'}
        className={`${styles.pill} ${isSaved ? styles.saved : ''}`}
        title="Alerts stay off until you turn them on"
      >
        {isSaved ? <Check size={15} /> : <BookmarkPlus size={15} />}
        {status === 'saving' ? 'Saving…' : isSaved ? 'Search saved' : 'Save search'}
      </button>
      {message && (
        <span className={styles.note} role="status">
          {message}{' '}
          {isSaved && onSavedOpenPanel && (
            <button type="button" className="text-btn" onClick={onSavedOpenPanel}>View saved searches</button>
          )}
        </span>
      )}
    </>
  );
}

function saveToGuestStorage(name: string, queryParams: Record<string, string>) {
  try {
    const raw = localStorage.getItem(GUEST_STORAGE_KEY);
    const existing = raw ? JSON.parse(raw) : [];
    const list = Array.isArray(existing) ? existing : [];
    const entry = {
      id: `guest_${Date.now()}`,
      name,
      queryParams,
      alertsEnabled: false,
      createdAt: new Date().toISOString()
    };
    const sameSearch = JSON.stringify(queryParams);
    const next = [entry, ...list.filter(item => JSON.stringify(item?.queryParams) !== sameSearch)].slice(0, 20);
    localStorage.setItem(GUEST_STORAGE_KEY, JSON.stringify(next));
  } catch {
    // Ignore storage quota errors
  }
}
