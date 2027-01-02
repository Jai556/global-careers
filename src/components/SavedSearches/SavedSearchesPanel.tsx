"use client";

import React, { useEffect, useState } from 'react';
import Link from 'next/link';
import { useSession } from 'next-auth/react';
import { Bell, BellOff, Bookmark, ExternalLink, Trash2 } from 'lucide-react';
import { startSignIn } from '@/lib/auth/startSignIn';
import { useCurrency } from '@/context/CurrencyContext';
import { buildActiveFilterChips, buildJobsUrl, type JobSearchParams } from '@/lib/jobSearch';

export interface SavedSearchItem {
  id: string;
  name: string;
  queryParams: Record<string, string>;
  alertsEnabled: boolean;
  createdAt: string;
}

const GUEST_STORAGE_KEY = 'savedSearches_guest';

export default function SavedSearchesPanel() {
  const { status: sessionStatus } = useSession();
  const isAuthenticated = sessionStatus === 'authenticated';
  const { currency, ratesToInr } = useCurrency();

  const [items, setItems] = useState<SavedSearchItem[]>([]);
  const [loading, setLoading] = useState(false);
  const [emailReady, setEmailReady] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);

  useEffect(() => {
    if (sessionStatus === 'loading') return;
    const request = new AbortController();

    queueMicrotask(() => {
      if (request.signal.aborted) return;
      if (!isAuthenticated) {
        try {
          const raw = localStorage.getItem(GUEST_STORAGE_KEY);
          const parsed = raw ? JSON.parse(raw) : [];
          setItems(Array.isArray(parsed) ? parsed : []);
        } catch {
          setItems([]);
        }
        return;
      }

      setLoading(true);
      fetch('/api/user/saved-searches', { signal: request.signal })
        .then(res => (res.ok ? res.json() : Promise.reject(new Error('unavailable'))))
        .then(data => {
          if (request.signal.aborted) return;
          setEmailReady(data.emailAlerts === true);
          const serverItems: SavedSearchItem[] = Array.isArray(data.savedSearches) ? data.savedSearches : [];
          if (data.persisted === false) {
            try {
              const raw = localStorage.getItem(GUEST_STORAGE_KEY);
              const localItems = raw ? JSON.parse(raw) : [];
              setItems(Array.isArray(localItems) ? localItems : []);
            } catch {
              setItems([]);
            }
          } else {
            setItems(serverItems);
          }
        })
        .catch(() => {
          if (!request.signal.aborted) setNotice('Could not load your saved searches. Reload the page to try again.');
        })
        .finally(() => {
          if (!request.signal.aborted) setLoading(false);
        });
    });

    return () => request.abort();
  }, [isAuthenticated, sessionStatus]);

  const handleToggleAlert = async (item: SavedSearchItem) => {
    if (!isAuthenticated || item.id.startsWith('guest_')) {
      setNotice('Sign in with Google to get email alerts.');
      return;
    }

    if (!emailReady && !item.alertsEnabled) {
      setNotice('Email alerts are not available yet. Your search is saved.');
      return;
    }

    const nextOptIn = !(item.alertsEnabled === true);
    setNotice(null);

    setItems(prev =>
      prev.map(s => (s.id === item.id ? { ...s, alertsEnabled: nextOptIn } : s))
    );

    try {
      const res = await fetch('/api/user/saved-searches', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ id: item.id, alertsEnabled: nextOptIn })
      });
      if (!res.ok) {
        setItems(prev =>
          prev.map(s => (s.id === item.id ? { ...s, alertsEnabled: item.alertsEnabled } : s))
        );
        setNotice('Could not change your email alert. Please try again.');
      }
    } catch {
      setItems(prev =>
        prev.map(s => (s.id === item.id ? { ...s, alertsEnabled: item.alertsEnabled } : s))
      );
      setNotice('Could not change your email alert. Please try again.');
    }
  };

  const handleDelete = async (item: SavedSearchItem) => {
    setNotice(null);
    if (!isAuthenticated || item.id.startsWith('guest_')) {
      const next = items.filter(s => s.id !== item.id);
      setItems(next);
      try {
        localStorage.setItem(GUEST_STORAGE_KEY, JSON.stringify(next));
      } catch {}
      return;
    }

    const prev = items;
    setItems(prev.filter(s => s.id !== item.id));
    try {
      const res = await fetch(`/api/user/saved-searches?id=${encodeURIComponent(item.id)}`, {
        method: 'DELETE'
      });
      if (!res.ok) {
        setItems(prev);
        setNotice('Could not delete saved search.');
      }
    } catch {
      setItems(prev);
      setNotice('Could not delete saved search.');
    }
  };

  return (
    <section
      aria-label="Saved searches and email alerts"
      style={{
        background: 'var(--surface)',
        border: '1px solid var(--line)',
        borderRadius: '12px',
        padding: '1.25rem',
        marginBottom: '1.5rem'
      }}
    >
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', flexWrap: 'wrap', gap: '0.75rem' }}>
        <div>
          <h3 style={{ margin: 0, fontSize: '1.1rem', fontWeight: 600, color: 'var(--ink)', display: 'flex', alignItems: 'center', gap: '0.45rem' }}>
            <Bookmark size={18} color="var(--link)" />
            Saved searches and email alerts
          </h3>
          <p style={{ margin: '0.25rem 0 0', fontSize: '0.875rem', color: 'var(--ink-2)' }}>
            Email alerts start <strong>off</strong>. Turn one on to get new jobs for that search, at most one email a day. Every email has an unsubscribe link.
          </p>
        </div>
        <Link
          href="/jobs"
          style={{
            fontSize: '0.875rem',
            fontWeight: 600,
            color: 'var(--link)',
            textDecoration: 'underline'
          }}
        >
          Browse Jobs &amp; Save More →
        </Link>
      </div>

      {notice && (
        <div style={{ marginTop: '0.75rem', padding: '0.6rem 0.8rem', borderRadius: '10px', background: 'var(--warn-soft)', border: '1px solid var(--warn-line)', color: 'var(--warn)', fontSize: '0.875rem' }}>
          {notice}
        </div>
      )}

      {!isAuthenticated && (
        <div style={{ marginTop: '0.85rem', padding: '0.75rem 0.9rem', borderRadius: '10px', background: 'var(--surface-2)', border: '1px solid var(--line)', display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '0.5rem', fontSize: '0.875rem', color: 'var(--ink-2)' }}>
          <span>Sign in to sync saved searches across devices and get email alerts.</span>
          <button
            type="button"
            onClick={startSignIn}
            style={{
              background: 'var(--btn)',
              color: 'var(--on-btn)',
              border: 'none',
              borderRadius: '10px',
              padding: '0.42rem 0.85rem',
              fontSize: '0.875rem',
              fontWeight: 600,
              cursor: 'pointer'
            }}
          >
            Sign in with Google
          </button>
        </div>
      )}

      {loading ? (
        <p style={{ marginTop: '1rem', fontSize: '0.875rem', color: 'var(--ink-3)' }}>Loading saved searches…</p>
      ) : items.length === 0 ? (
        <p style={{ marginTop: '1rem', fontSize: '0.875rem', color: 'var(--ink-3)' }}>
          No saved searches yet. Use the <strong>Save Search</strong> button on any job search filter combination to revisit it quickly.
        </p>
      ) : (
        <div style={{ marginTop: '1rem', display: 'grid', gap: '0.75rem' }}>
          {items.map(item => {
            const safeParams =
              item.queryParams && typeof item.queryParams === 'object' ? item.queryParams : {};
            const chips = buildActiveFilterChips(safeParams as JobSearchParams, currency, ratesToInr);
            const runUrl = buildJobsUrl(safeParams);
            const optedIn = item.alertsEnabled === true;

            return (
              <div
                key={item.id}
                style={{
                  border: '1px solid var(--line)',
                  borderRadius: '10px',
                  padding: '0.85rem 1rem',
                  background: 'var(--surface-2)',
                  display: 'flex',
                  justifyContent: 'space-between',
                  alignItems: 'center',
                  flexWrap: 'wrap',
                  gap: '0.75rem'
                }}
              >
                <div style={{ minWidth: '200px', flex: '1 1 260px' }}>
                  <div style={{ fontWeight: 600, fontSize: '0.9375rem', color: 'var(--ink)' }}>{item.name}</div>
                  {chips.length > 0 && (
                    <div style={{ display: 'flex', flexWrap: 'wrap', gap: '0.35rem', marginTop: '0.35rem' }}>
                      {chips.map(c => (
                        <span
                          key={c.key}
                          style={{
                            fontSize: '0.8125rem',
                            background: 'var(--surface)',
                            border: '1px solid var(--line)',
                            borderRadius: '999px',
                            padding: '0.15rem 0.5rem',
                            color: 'var(--ink-2)'
                          }}
                        >
                          {c.label}: {c.valueLabel}
                        </span>
                      ))}
                    </div>
                  )}
                </div>

                <div style={{ display: 'flex', alignItems: 'center', flexWrap: 'wrap', gap: '0.55rem' }}>
                  <button
                    type="button"
                    onClick={() => void handleToggleAlert(item)}
                    aria-pressed={optedIn}
                    style={{
                      display: 'inline-flex',
                      alignItems: 'center',
                      gap: '0.32rem',
                      padding: '0.38rem 0.7rem',
                      borderRadius: '10px',
                      border: optedIn ? '1px solid var(--ok-line)' : '1px solid var(--line)',
                      background: optedIn ? 'var(--ok-soft)' : 'var(--surface)',
                      color: optedIn ? 'var(--ok)' : 'var(--ink-2)',
                      fontSize: '0.8125rem',
                      fontWeight: 600,
                      cursor: 'pointer'
                    }}
                    title="Turn email alerts on or off for this saved search"
                  >
                    {optedIn ? <Bell size={14} /> : <BellOff size={14} />}
                    {optedIn ? 'Email alerts: on' : 'Email alerts: off'}
                  </button>

                  <Link
                    href={runUrl}
                    style={{
                      display: 'inline-flex',
                      alignItems: 'center',
                      gap: '0.3rem',
                      padding: '0.38rem 0.75rem',
                      borderRadius: '10px',
                      background: 'var(--btn)',
                      color: 'var(--on-btn)',
                      fontSize: '0.8125rem',
                      fontWeight: 600
                    }}
                  >
                    Run Search <ExternalLink size={13} />
                  </Link>

                  <button
                    type="button"
                    onClick={() => void handleDelete(item)}
                    aria-label={`Delete saved search ${item.name}`}
                    style={{
                      display: 'inline-flex',
                      alignItems: 'center',
                      justifyContent: 'center',
                      padding: '0.38rem 0.55rem',
                      borderRadius: '10px',
                      border: '1px solid var(--bad-line)',
                      background: 'var(--bad-soft)',
                      color: 'var(--bad)',
                      cursor: 'pointer'
                    }}
                  >
                    <Trash2 size={14} />
                  </button>
                </div>
              </div>
            );
          })}
        </div>
      )}
    </section>
  );
}
