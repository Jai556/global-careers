"use client";

import React, { useEffect, useState } from 'react';
import Link from 'next/link';
import { signIn, useSession } from 'next-auth/react';
import { Bell, BellOff, Bookmark, ExternalLink, Trash2 } from 'lucide-react';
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

  const [items, setItems] = useState<SavedSearchItem[]>([]);
  const [loading, setLoading] = useState(false);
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
        .then(res => (res.ok ? res.json() : null))
        .then(data => {
          if (request.signal.aborted || !data) return;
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
        .catch(() => {})
        .finally(() => {
          if (!request.signal.aborted) setLoading(false);
        });
    });

    return () => request.abort();
  }, [isAuthenticated, sessionStatus]);

  const handleToggleAlert = async (item: SavedSearchItem) => {
    if (!isAuthenticated || item.id.startsWith('guest_')) {
      setNotice('Sign in with Google to enable opt-in alerts synced to your account.');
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
        setNotice('Could not update alert opt-in preference.');
      }
    } catch {
      setItems(prev =>
        prev.map(s => (s.id === item.id ? { ...s, alertsEnabled: item.alertsEnabled } : s))
      );
      setNotice('Could not update alert opt-in preference.');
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
      aria-label="Saved searches and opt-in alerts"
      style={{
        background: '#ffffff',
        border: '1px solid #cbd5e1',
        borderRadius: '12px',
        padding: '1.25rem',
        marginBottom: '1.5rem'
      }}
    >
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', flexWrap: 'wrap', gap: '0.75rem' }}>
        <div>
          <h3 style={{ margin: 0, fontSize: '1.1rem', fontWeight: 700, color: '#0f172a', display: 'flex', alignItems: 'center', gap: '0.45rem' }}>
            <Bookmark size={18} color="#0284c7" />
            Saved Searches &amp; Opt-In Alerts
          </h3>
          <p style={{ margin: '0.25rem 0 0', fontSize: '0.84rem', color: '#475569' }}>
            Alerts always start <strong>OFF</strong>. Notifications only send if you explicitly opt in on a saved search or in alert preferences.
          </p>
        </div>
        <Link
          href="/jobs"
          style={{
            fontSize: '0.84rem',
            fontWeight: 600,
            color: '#0284c7',
            textDecoration: 'underline'
          }}
        >
          Browse Jobs &amp; Save More →
        </Link>
      </div>

      {notice && (
        <div style={{ marginTop: '0.75rem', padding: '0.6rem 0.8rem', borderRadius: '8px', background: '#fffbeb', border: '1px solid #fde68a', color: '#92400e', fontSize: '0.82rem' }}>
          {notice}
        </div>
      )}

      {!isAuthenticated && (
        <div style={{ marginTop: '0.85rem', padding: '0.75rem 0.9rem', borderRadius: '8px', background: '#f8fafc', border: '1px solid #e2e8f0', display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '0.5rem', fontSize: '0.83rem', color: '#334155' }}>
          <span>Sign in to sync saved searches across devices and opt into Telegram job alerts.</span>
          <button
            type="button"
            onClick={() => signIn('google')}
            style={{
              background: '#0284c7',
              color: '#fff',
              border: 'none',
              borderRadius: '6px',
              padding: '0.42rem 0.85rem',
              fontSize: '0.82rem',
              fontWeight: 600,
              cursor: 'pointer'
            }}
          >
            Sign in with Google
          </button>
        </div>
      )}

      {loading ? (
        <p style={{ marginTop: '1rem', fontSize: '0.86rem', color: '#64748b' }}>Loading saved searches…</p>
      ) : items.length === 0 ? (
        <p style={{ marginTop: '1rem', fontSize: '0.86rem', color: '#64748b' }}>
          No saved searches yet. Use the <strong>Save Search</strong> button on any job search filter combination to revisit it quickly.
        </p>
      ) : (
        <div style={{ marginTop: '1rem', display: 'grid', gap: '0.75rem' }}>
          {items.map(item => {
            const safeParams =
              item.queryParams && typeof item.queryParams === 'object' ? item.queryParams : {};
            const chips = buildActiveFilterChips(safeParams as JobSearchParams);
            const runUrl = buildJobsUrl(safeParams);
            const optedIn = item.alertsEnabled === true;

            return (
              <div
                key={item.id}
                style={{
                  border: '1px solid #e2e8f0',
                  borderRadius: '10px',
                  padding: '0.85rem 1rem',
                  background: '#f8fafc',
                  display: 'flex',
                  justifyContent: 'space-between',
                  alignItems: 'center',
                  flexWrap: 'wrap',
                  gap: '0.75rem'
                }}
              >
                <div style={{ minWidth: '200px', flex: '1 1 260px' }}>
                  <div style={{ fontWeight: 700, fontSize: '0.95rem', color: '#0f172a' }}>{item.name}</div>
                  {chips.length > 0 && (
                    <div style={{ display: 'flex', flexWrap: 'wrap', gap: '0.35rem', marginTop: '0.35rem' }}>
                      {chips.map(c => (
                        <span
                          key={c.key}
                          style={{
                            fontSize: '0.75rem',
                            background: '#ffffff',
                            border: '1px solid #cbd5e1',
                            borderRadius: '999px',
                            padding: '0.15rem 0.5rem',
                            color: '#334155'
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
                      borderRadius: '8px',
                      border: optedIn ? '1px solid #86efac' : '1px solid #cbd5e1',
                      background: optedIn ? '#dcfce7' : '#ffffff',
                      color: optedIn ? '#15803d' : '#475569',
                      fontSize: '0.79rem',
                      fontWeight: 600,
                      cursor: 'pointer'
                    }}
                    title="Opt in or out of notifications for this saved search"
                  >
                    {optedIn ? <Bell size={14} /> : <BellOff size={14} />}
                    {optedIn ? 'Alerts: Opted in' : 'Alerts: Off'}
                  </button>

                  <Link
                    href={runUrl}
                    style={{
                      display: 'inline-flex',
                      alignItems: 'center',
                      gap: '0.3rem',
                      padding: '0.38rem 0.75rem',
                      borderRadius: '8px',
                      background: '#0284c7',
                      color: '#ffffff',
                      fontSize: '0.79rem',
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
                      borderRadius: '8px',
                      border: '1px solid #fecaca',
                      background: '#fef2f2',
                      color: '#b91c1c',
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
