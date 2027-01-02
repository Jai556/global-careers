"use client";

import React, { useState, useEffect, useCallback } from 'react';
import { Users, RefreshCw, Search, Mail, FileText, Send, CheckCircle2 } from 'lucide-react';
import { formatDaysAgo } from '../../lib/dateUtils';
import styles from '../AutoApplier/AutoApplierManager.module.css';

interface AdminUserRow {
  id: string;
  name: string | null;
  email: string;
  applicationEmail: string | null;
  collegeName: string | null;
  degreeBranch: string | null;
  graduationYear: number | null;
  readinessScore: number | null;
  hasGithub: boolean;
  hasLinkedin: boolean;
  hasResume: boolean;
  hasTelegram: boolean;
  experienceLevel: string | null;
  targetRoles: string[];
  applicationsCount: number;
  targetCompaniesCount: number;
  createdAt: string;
}

interface AdminStats {
  totalUsers: number;
  newLast24h: number;
  newLast7d: number;
  withResumeCount: number;
  withTelegramCount: number;
}

interface FunnelTotals {
  search: number;
  detail: number;
  apply: number;
  save: number;
  return: number;
}

interface FunnelMetrics {
  totals7d: FunnelTotals;
  totals30d: FunnelTotals;
}

interface SupportRow {
  id: string;
  senderName: string;
  senderEmail: string;
  category: string;
  subject: string;
  message: string;
  pageUrl: string | null;
  deliveryStatus: string;
  createdAt: string;
}

export default function AdminOverviewPanel() {
  const [stats, setStats] = useState<AdminStats | null>(null);
  const [funnelMetrics, setFunnelMetrics] = useState<FunnelMetrics | null>(null);
  const [users, setUsers] = useState<AdminUserRow[]>([]);
  const [supportMessages, setSupportMessages] = useState<SupportRow[]>([]);
  const [query, setQuery] = useState('');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const loadAdminOverview = useCallback((searchText = '', signal?: AbortSignal) => {
    const qs = searchText.trim() ? `?q=${encodeURIComponent(searchText.trim())}` : '';
    return Promise.all([
      fetch(`/api/admin/users${qs}`, { signal }),
      fetch('/api/contact', { signal })
    ]).then(async ([usersRes, contactRes]) => {
      if (usersRes.ok) {
        const usersData = await usersRes.json();
        if (signal?.aborted) return;
        setStats(usersData.stats || null);
        setFunnelMetrics(usersData.funnelMetrics || null);
        setUsers(Array.isArray(usersData.users) ? usersData.users : []);
      } else {
        const errData = await usersRes.json().catch(() => ({}));
        if (signal?.aborted) return;
        setError(errData.error || 'Could not load registered users.');
      }

      if (contactRes.ok) {
        const contactData = await contactRes.json();
        if (signal?.aborted) return;
        setSupportMessages(Array.isArray(contactData.messages) ? contactData.messages : []);
      }
    }).catch(() => {
      if (!signal?.aborted) setError('Unable to reach admin endpoints right now.');
    }).finally(() => {
      if (!signal?.aborted) setLoading(false);
    });
  }, []);

  useEffect(() => {
    const request = new AbortController();
    void loadAdminOverview('', request.signal);
    return () => request.abort();
  }, [loadAdminOverview]);

  function searchUsers() {
    setLoading(true);
    setError(null);
    void loadAdminOverview(query);
  }

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: '1.25rem' }}>
      {/* Registered Users Card */}
      <div className={styles.card}>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '0.75rem' }}>
          <div>
            <h3 style={{ margin: 0, fontSize: '1.15rem', fontWeight: 600, display: 'flex', alignItems: 'center', gap: '0.45rem' }}>
              <Users size={19} color="var(--link)" />
              Registered Users &amp; Signups
            </h3>
            <p style={{ margin: '0.25rem 0 0', color: 'var(--ink-3)', fontSize: '0.875rem' }}>
              Live user accounts registered in PostgreSQL, sorted newest first.
            </p>
          </div>
          <button
            type="button"
            onClick={searchUsers}
            disabled={loading}
            className={styles.secondaryBtn}
            style={{ display: 'inline-flex', alignItems: 'center', gap: '0.35rem' }}
          >
            <RefreshCw size={14} /> {loading ? 'Refreshing...' : 'Refresh'}
          </button>
        </div>

        {stats && (
          <div
            style={{
              marginTop: '1rem',
              display: 'grid',
              gridTemplateColumns: 'repeat(auto-fit, minmax(135px, 1fr))',
              gap: '0.7rem'
            }}
          >
            <div style={{ background: 'var(--surface-2)', border: '1px solid var(--line)', borderRadius: '10px', padding: '0.75rem 0.9rem' }}>
              <div style={{ fontSize: '1.35rem', fontWeight: 600, color: 'var(--link)' }}>{stats.totalUsers}</div>
              <div style={{ fontSize: '0.8125rem', color: 'var(--ink-3)', fontWeight: 600 }}>Total Registered</div>
            </div>
            <div style={{ background: 'var(--ok-soft)', border: '1px solid var(--ok-line)', borderRadius: '10px', padding: '0.75rem 0.9rem' }}>
              <div style={{ fontSize: '1.35rem', fontWeight: 600, color: 'var(--ok)' }}>{stats.newLast24h}</div>
              <div style={{ fontSize: '0.8125rem', color: 'var(--ok)', fontWeight: 600 }}>New (Last 24h)</div>
            </div>
            <div style={{ background: 'var(--accent-soft)', border: '1px solid var(--line)', borderRadius: '10px', padding: '0.75rem 0.9rem' }}>
              <div style={{ fontSize: '1.35rem', fontWeight: 600, color: 'var(--link)' }}>{stats.newLast7d}</div>
              <div style={{ fontSize: '0.8125rem', color: 'var(--link)', fontWeight: 600 }}>New (Last 7d)</div>
            </div>
            <div style={{ background: 'var(--surface-2)', border: '1px solid var(--line)', borderRadius: '10px', padding: '0.75rem 0.9rem' }}>
              <div style={{ fontSize: '1.35rem', fontWeight: 600, color: 'var(--ink)' }}>{stats.withResumeCount}</div>
              <div style={{ fontSize: '0.8125rem', color: 'var(--ink-3)', fontWeight: 600 }}>With PDF Resume</div>
            </div>
            <div style={{ background: 'var(--surface-2)', border: '1px solid var(--line)', borderRadius: '10px', padding: '0.75rem 0.9rem' }}>
              <div style={{ fontSize: '1.35rem', fontWeight: 600, color: 'var(--link)' }}>{stats.withTelegramCount}</div>
              <div style={{ fontSize: '0.8125rem', color: 'var(--ink-3)', fontWeight: 600 }}>Telegram Linked</div>
            </div>
          </div>
        )}

        {funnelMetrics && (
          <div
            style={{
              marginTop: '1rem',
              padding: '0.9rem 1rem',
              borderRadius: '10px',
              border: '1px solid var(--line)',
              background: 'var(--surface-2)'
            }}
          >
            <div style={{ fontWeight: 600, fontSize: '0.875rem', color: 'var(--ink)', marginBottom: '0.45rem' }}>
              Privacy-Conscious Discovery Funnel (Last 7d / 30d Aggregate UTC Counts)
            </div>
            <div style={{ fontSize: '0.8125rem', color: 'var(--ink-3)', marginBottom: '0.65rem' }}>
              No cookies, IP addresses, user IDs, or personal queries. Honors browser DNT and Global Privacy Control.
            </div>
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(115px, 1fr))', gap: '0.55rem' }}>
              {(
                [
                  ['Searches', 'search'],
                  ['Job Details', 'detail'],
                  ['Source Applies', 'apply'],
                  ['Saves / Searches', 'save'],
                  ['Return Days', 'return']
                ] as const
              ).map(([label, key]) => (
                <div key={key} style={{ background: 'var(--surface)', border: '1px solid var(--line)', borderRadius: '10px', padding: '0.55rem 0.7rem' }}>
                  <div style={{ fontSize: '1.1rem', fontWeight: 600, color: 'var(--ink)' }}>
                    {funnelMetrics.totals7d[key]} <span style={{ fontSize: '0.8125rem', color: 'var(--ink-3)', fontWeight: 600 }}>/ {funnelMetrics.totals30d[key]}</span>
                  </div>
                  <div style={{ fontSize: '0.8125rem', color: 'var(--ink-3)', fontWeight: 600 }}>{label}</div>
                </div>
              ))}
            </div>
          </div>
        )}

        <form
          onSubmit={(e) => {
            e.preventDefault();
            searchUsers();
          }}
          className={styles.inlineInputRow}
        >
          <input
            type="text"
            className={`${styles.input} ${styles.inlineFieldUrl}`}
            placeholder="Search users by name, email, or college..."
            value={query}
            onChange={(e) => setQuery(e.target.value)}
          />
          <button type="submit" className={styles.primaryBtn} disabled={loading}>
            <Search size={14} /> Filter
          </button>
        </form>

        {error && (
          <div style={{ marginTop: '0.85rem', padding: '0.75rem 1rem', borderRadius: '10px', background: 'var(--bad-soft)', color: 'var(--bad)', fontSize: '0.875rem' }}>
            {error}
          </div>
        )}

        <div className={styles.tableWrapper}>
          <table className={styles.statusTable}>
            <thead>
              <tr>
                <th>User</th>
                <th>Signed Up</th>
                <th>Profile &amp; Setup</th>
                <th>Campus / Level</th>
                <th>Activity</th>
              </tr>
            </thead>
            <tbody>
              {users.length === 0 ? (
                <tr>
                  <td colSpan={5} style={{ textAlign: 'center', padding: '1.5rem', color: 'var(--ink-3)' }}>
                    {loading ? 'Loading registered users...' : 'No matching users found.'}
                  </td>
                </tr>
              ) : (
                users.map((u) => (
                  <tr key={u.id}>
                    <td>
                      <div style={{ fontWeight: 600, color: 'var(--ink)' }}>{u.name || 'Unnamed User'}</div>
                      <div style={{ fontSize: '0.875rem', color: 'var(--link)', wordBreak: 'break-all' }}>{u.email}</div>
                      {u.applicationEmail && u.applicationEmail.toLowerCase() !== u.email.toLowerCase() && (
                        <div style={{ fontSize: '0.8125rem', color: 'var(--ink-3)' }}>App email: {u.applicationEmail}</div>
                      )}
                    </td>
                    <td>
                      <div style={{ fontSize: '0.875rem' }}>{new Date(u.createdAt).toLocaleDateString()}</div>
                      <div className={styles.daysAgoText}>{formatDaysAgo(u.createdAt)}</div>
                    </td>
                    <td>
                      <div style={{ display: 'flex', flexWrap: 'wrap', gap: '0.3rem' }}>
                        <span
                          className={`${styles.statusBadge} ${u.hasResume ? styles.statusSubmitted : styles.statusRejected}`}
                          style={{ display: 'inline-flex', alignItems: 'center', gap: '0.2rem' }}
                        >
                          <FileText size={11} /> {u.hasResume ? 'Resume' : 'No Resume'}
                        </span>
                        <span
                          className={`${styles.statusBadge} ${u.hasTelegram ? styles.statusInterview : styles.statusRejected}`}
                          style={{ display: 'inline-flex', alignItems: 'center', gap: '0.2rem' }}
                        >
                          <Send size={11} /> {u.hasTelegram ? 'Telegram' : 'No TG'}
                        </span>
                        {u.readinessScore !== null && (
                          <span className={`${styles.statusBadge} ${styles.statusQueued}`}>
                            Score {u.readinessScore}/100
                          </span>
                        )}
                      </div>
                    </td>
                    <td>
                      <div style={{ fontSize: '0.875rem', color: 'var(--ink-2)' }}>
                        {u.experienceLevel ? u.experienceLevel.toUpperCase() : '—'}
                        {u.graduationYear ? ` • ${u.graduationYear}` : ''}
                      </div>
                      {(u.collegeName || u.degreeBranch) && (
                        <div style={{ fontSize: '0.8125rem', color: 'var(--ink-3)' }}>
                          {[u.collegeName, u.degreeBranch].filter(Boolean).join(' · ')}
                        </div>
                      )}
                    </td>
                    <td>
                      <div style={{ fontSize: '0.875rem', color: 'var(--ink-2)' }}>
                        {u.applicationsCount} app(s) • {u.targetCompaniesCount} companies
                      </div>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* Latest Contact / Bug Submissions */}
      <div className={styles.card}>
        <h3 style={{ margin: 0, fontSize: '1.1rem', fontWeight: 600, display: 'flex', alignItems: 'center', gap: '0.45rem' }}>
          <Mail size={18} color="var(--link)" />
          Latest Bug Reports &amp; Suggestions ({supportMessages.length})
        </h3>
        <p style={{ margin: '0.25rem 0 0', color: 'var(--ink-3)', fontSize: '0.875rem' }}>
          Messages submitted via Contact / Report Bug.
        </p>

        <div className={styles.tableWrapper}>
          <table className={styles.statusTable}>
            <thead>
              <tr>
                <th>From</th>
                <th>Category</th>
                <th>Subject &amp; Message</th>
                <th>Status</th>
                <th>Date</th>
              </tr>
            </thead>
            <tbody>
              {supportMessages.length === 0 ? (
                <tr>
                  <td colSpan={5} style={{ textAlign: 'center', padding: '1.25rem', color: 'var(--ink-3)' }}>
                    No bug reports or suggestions submitted yet.
                  </td>
                </tr>
              ) : (
                supportMessages.map((msg) => (
                  <tr key={msg.id}>
                    <td>
                      <div style={{ fontWeight: 600 }}>{msg.senderName}</div>
                      <a
                        href={`mailto:${msg.senderEmail}?subject=${encodeURIComponent(`Re: ${msg.subject}`)}`}
                        style={{ fontSize: '0.8125rem', color: 'var(--link)', wordBreak: 'break-all' }}
                      >
                        {msg.senderEmail}
                      </a>
                    </td>
                    <td>
                      <span className={`${styles.statusBadge} ${msg.category === 'bug' ? styles.statusFailed : styles.statusQueued}`}>
                        {msg.category.toUpperCase()}
                      </span>
                    </td>
                    <td>
                      <div style={{ fontWeight: 600, fontSize: '0.875rem', color: 'var(--ink)' }}>{msg.subject}</div>
                      <div style={{ fontSize: '0.875rem', color: 'var(--ink-2)', marginTop: '0.2rem', whiteSpace: 'pre-wrap' }}>
                        {msg.message}
                      </div>
                    </td>
                    <td>
                      <span
                        className={`${styles.statusBadge} ${msg.deliveryStatus === 'EMAILED' ? styles.statusSubmitted : styles.statusShelved}`}
                        style={{ display: 'inline-flex', alignItems: 'center', gap: '0.2rem' }}
                      >
                        {msg.deliveryStatus === 'EMAILED' && <CheckCircle2 size={11} />}
                        {msg.deliveryStatus}
                      </span>
                    </td>
                    <td>
                      <div style={{ fontSize: '0.875rem' }}>{new Date(msg.createdAt).toLocaleDateString()}</div>
                      <div className={styles.daysAgoText}>{formatDaysAgo(msg.createdAt)}</div>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}
