"use client";

import React, { useState } from 'react';
import { useSearchParams } from 'next/navigation';
import { BookmarkPlus, Check } from 'lucide-react';
import { buildActiveFilterChips, type JobSearchParams } from '@/lib/jobSearch';
import { trackFunnelStep } from '@/lib/analytics/funnelClient';
import { useSearchNavigation } from './SearchContext';

const ALLOWED_KEYS = [
  'skill',
  'country',
  'remote',
  'minSalary',
  'minStipend',
  'experience',
  'startup',
  'visa',
  'salaryDisclosed',
  'company'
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

      saveToGuestStorage(derivedName, queryParams);
      trackFunnelStep('save');
      setStatus('saved_guest');
      setMessage('Saved locally (alerts off)');
    } catch {
      setStatus('error');
      setMessage('Could not save search');
    }
  };

  const isSaved = status === 'saved_account' || status === 'saved_guest';

  return (
    <div style={{ display: 'inline-flex', alignItems: 'center', gap: '0.5rem', flexWrap: 'wrap' }}>
      <button
        type="button"
        onClick={handleSaveSearch}
        disabled={status === 'saving'}
        style={{
          display: 'inline-flex',
          alignItems: 'center',
          gap: '0.35rem',
          padding: '0.45rem 0.85rem',
          borderRadius: '8px',
          border: isSaved ? '1px solid #86efac' : '1px solid #bae6fd',
          background: isSaved ? '#dcfce7' : '#f0f9ff',
          color: isSaved ? '#15803d' : '#0369a1',
          fontSize: '0.84rem',
          fontWeight: 600,
          cursor: 'pointer'
        }}
        title="Save this search (alerts stay OFF unless you explicitly opt in)"
      >
        {isSaved ? <Check size={15} /> : <BookmarkPlus size={15} />}
        {status === 'saving' ? 'Saving...' : isSaved ? 'Search Saved' : 'Save Search'}
      </button>
      {message && (
        <span style={{ fontSize: '0.78rem', color: '#475569' }}>
          {message}
          {onSavedOpenPanel && (
            <>
              {' · '}
              <button
                type="button"
                onClick={onSavedOpenPanel}
                style={{
                  border: 'none',
                  background: 'transparent',
                  color: '#0284c7',
                  fontWeight: 600,
                  textDecoration: 'underline',
                  cursor: 'pointer',
                  padding: 0,
                  fontSize: '0.78rem'
                }}
              >
                View saved searches
              </button>
            </>
          )}
        </span>
      )}
    </div>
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
    const next = [entry, ...list].slice(0, 20);
    localStorage.setItem(GUEST_STORAGE_KEY, JSON.stringify(next));
  } catch {
    // Ignore storage quota errors
  }
}
