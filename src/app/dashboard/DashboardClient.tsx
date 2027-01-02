"use client";

import React, { Suspense, useState, useEffect, useMemo } from 'react';
import dynamic from 'next/dynamic';
import Link from 'next/link';
import { useRouter, useSearchParams } from 'next/navigation';
import { useSession } from 'next-auth/react';
import { handleStaleUnauthorized } from '../../lib/auth/clearStaleSession';
import { useUserActivity, ActivityRecord } from '../../context/UserActivityContext';
import { formatDaysAgo } from '../../lib/dateUtils';
import styles from './dashboard.module.css';
import { BarChart, Bar, CartesianGrid, XAxis, YAxis, Tooltip, ResponsiveContainer, Legend } from 'recharts';
import Sky from '../../components/Sky/Sky';
import AutoApplierManager, { WorkspaceSection } from '../../components/AutoApplier/AutoApplierManager';
import SavedSearchesPanel from '../../components/SavedSearches/SavedSearchesPanel';
import CompanyLogo from '../../components/CompanyLogo/CompanyLogo';
import ContactSupportForm from '../../components/Contact/ContactSupportForm';
import { inferCompanyWebsiteFromNameOrUrl } from '../../lib/companyLogo';
import { getErrorMessage } from '@/lib/errorMessage';
import type { SyncRun } from '@prisma/client';
import { syncReason } from '@/lib/syncReason';
import type { JobIngestionSummary } from '@/lib/ingestion/syncJobs';

const AdminRunnerTools = dynamic(
  () => import('../../components/Admin/AdminRunnerTools'),
  { ssr: false }
);

type SyncHealth = {
  sources: { name: string; enabled: boolean; lastAttemptAt: string | null; lastSyncedAt: string | null }[];
  boards: { companyName: string; consecutiveFailures: number; lastSuccessfulPollAt: string | null }[];
};

type DashboardTab =
  | 'profile'
  | 'companies'
  | 'applied'
  | 'viewed'
  | 'insights'
  | 'privacy'
  | 'contact'
  | 'sync'
  | 'admin';

/** On phones the sections scroll sideways, so keep the current one in sight. */
function scrollTabIntoView(tab: HTMLButtonElement | null) {
  const strip = tab?.parentElement;
  if (tab && strip) strip.scrollLeft = tab.offsetLeft - 16;
}

function isWorkspaceSection(tab: DashboardTab): tab is WorkspaceSection {
  return tab === 'profile' || tab === 'companies' || tab === 'applied' || tab === 'privacy';
}

const TABS: { id: DashboardTab; label: string; adminOnly?: boolean }[] = [
  { id: 'profile', label: 'Profile & resume' },
  { id: 'applied', label: 'Applications' },
  { id: 'companies', label: 'Companies' },
  { id: 'viewed', label: 'Recently viewed' },
  { id: 'insights', label: 'Insights' },
  { id: 'privacy', label: 'Account & data' },
  { id: 'contact', label: 'Contact' },
  { id: 'sync', label: 'Job sync', adminOnly: true },
  { id: 'admin', label: 'Admin tools', adminOnly: true }
];

/** Ranked counts with the number beside each bar, so nothing depends on reading an axis. */
function BarList({ title, rows, empty }: { title: string; rows: { name: string; count: number }[]; empty: string }) {
  const max = Math.max(1, ...rows.map(row => row.count));
  return (
    <section className={styles.chartCard}>
      <h2>{title}</h2>
      {rows.length === 0 ? <p className={styles.noData}>{empty}</p> : (
        <ul className={styles.bars}>
          {rows.map(row => (
            <li key={row.name}>
              <span>{row.name}</span>
              <strong>{row.count}</strong>
              <i aria-hidden="true" style={{ width: `${(row.count / max) * 100}%` }} />
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}

function DashboardContent() {
  const searchParams = useSearchParams();
  const router = useRouter();
  const [activityDate] = useState(() => Date.now());
  const [hasAdminSession, setHasAdminSession] = useState(false);
  const [syncHealth, setSyncHealth] = useState<SyncHealth | null>(null);
  const [syncLogs, setSyncLogs] = useState<(Omit<SyncRun, 'startedAt'> & { startedAt: string })[]>([]);
  const [isSyncing, setIsSyncing] = useState(false);
  const [syncResult, setSyncResult] = useState<JobIngestionSummary | null>(null);
  const [syncError, setSyncError] = useState<string | null>(null);

  const { status: sessionStatus } = useSession();
  const isAdmin = sessionStatus === 'authenticated' && hasAdminSession;
  const { recentlyViewed, appliedJobs, savedCompaniesCount, activityReady } = useUserActivity();
  const tab = searchParams.get('tab');
  let activeTab: DashboardTab = 'profile';
  if (tab === 'companies' || tab === 'applied' || tab === 'viewed' || tab === 'insights' || tab === 'privacy' || tab === 'contact') {
    activeTab = tab;
  } else if ((tab === 'sync' || tab === 'admin') && isAdmin) {
    activeTab = tab;
  }

  function setActiveTab(nextTab: DashboardTab) {
    const params = new URLSearchParams(searchParams.toString());
    params.set('tab', nextTab);
    router.replace(`/dashboard?${params.toString()}`, { scroll: false });
  }

  const summaryCounts = useMemo(() => {
    let saved = 0;
    let applied = 0;
    let interviewing = 0;
    let selected = 0;
    let needsReview = 0;

    appliedJobs.forEach((job) => {
      const st = (job.status || 'SUBMITTED').toUpperCase();
      if (st === 'QUEUED') {
        saved++;
      } else if (st === 'INTERVIEW') {
        interviewing++;
        applied++;
      } else if (st === 'SELECTED') {
        selected++;
        applied++;
      } else if (st === 'NEEDS_REVIEW') {
        needsReview++;
      } else if (st === 'SUBMITTED' || st === 'COMPLETED') {
        applied++;
      }
    });

    return { saved, applied, interviewing, selected, needsReview };
  }, [appliedJobs]);

  useEffect(() => {
    if (sessionStatus !== 'authenticated') {
      return;
    }
    fetch('/api/user/session-meta')
      .then(res => {
        if (handleStaleUnauthorized(res.status)) return null;
        return res.ok ? res.json() : null;
      })
      .then(data => {
        if (data?.isAdmin) setHasAdminSession(true);
      })
      .catch(() => {});
  }, [sessionStatus]);

  useEffect(() => {
    if (activeTab === 'sync' && isAdmin) {
      fetch('/api/cron/sync-logs?health=1')
        .then(res => (res.ok ? res.json() : null))
        .then(data => { if (data) setSyncHealth(data); })
        .catch(() => {});
      fetch('/api/cron/sync-logs')
        .then(res => (res.ok ? res.json() : []))
        .then(data => {
          if (Array.isArray(data)) setSyncLogs(data);
        })
        .catch(() => {});
    }
  }, [activeTab, isAdmin]);

  const handleSyncJobs = async () => {
    setIsSyncing(true);
    setSyncResult(null);
    setSyncError(null);
    try {
      const res = await fetch('/api/admin/sync', { method: 'POST' });
      const data = await res.json();
      if (res.ok) {
        setSyncResult(data);
        const [logsRes, healthRes] = await Promise.all([
          fetch('/api/cron/sync-logs'),
          fetch('/api/cron/sync-logs?health=1')
        ]);
        if (healthRes.ok) setSyncHealth(await healthRes.json());
        const logsData = await logsRes.json();
        if (Array.isArray(logsData)) setSyncLogs(logsData);
      } else {
        setSyncError(data.error || 'Could not trigger job sync.');
      }
    } catch (e) {
      setSyncError(getErrorMessage(e) || 'Unable to run job sync.');
    } finally {
      setIsSyncing(false);
    }
  };

  const groupRecords = (records: ActivityRecord[]) => {
    const groups: { [key: string]: ActivityRecord[] } = {};
    records.forEach(r => {
      const date = new Date(r.timestamp);
      const dateString = date.toLocaleDateString('en-US', { weekday: 'short', month: 'short', day: 'numeric' });
      if (!groups[dateString]) groups[dateString] = [];
      groups[dateString].push(r);
    });
    return groups;
  };

  const viewedGroups = groupRecords(recentlyViewed);

  const getMostViewedCompanies = () => {
    const counts: { [key: string]: number } = {};
    recentlyViewed.forEach(r => {
      counts[r.companyName] = (counts[r.companyName] || 0) + 1;
    });
    return Object.entries(counts)
      .map(([name, count]) => ({ name, count }))
      .sort((a, b) => b.count - a.count)
      .slice(0, 6);
  };

  const getMostAppliedCompanies = () => {
    const counts: { [key: string]: number } = {};
    appliedJobs.forEach(r => {
      const label = r.companyName || r.jobTitle;
      if (!label) return;
      counts[label] = (counts[label] || 0) + 1;
    });
    return Object.entries(counts)
      .map(([name, count]) => ({ name, count }))
      .sort((a, b) => b.count - a.count)
      .slice(0, 6);
  };

  const getStageFunnelData = () => [
    { name: 'Saved', count: summaryCounts.saved },
    { name: 'Applied', count: summaryCounts.applied },
    { name: 'Interview', count: summaryCounts.interviewing },
    { name: 'Selected', count: summaryCounts.selected },
    { name: 'Needs review', count: summaryCounts.needsReview }
  ];

  const getDriveTypeBreakdown = () => {
    const labels: Record<string, string> = {
      ON_CAMPUS: 'On-Campus',
      OFF_CAMPUS: 'Off-Campus',
      GLOBAL: 'Global / Remote'
    };
    const counts: Record<string, number> = {
      ON_CAMPUS: 0,
      OFF_CAMPUS: 0,
      GLOBAL: 0
    };
    appliedJobs.forEach(r => {
      const dt = (r.driveType || 'OFF_CAMPUS').toUpperCase();
      counts[dt] = (counts[dt] || 0) + 1;
    });
    return Object.entries(counts)
      .map(([key, count]) => ({ name: labels[key] || key, count }));
  };

  // Every one of the last 14 days, in the viewer's own time zone, including quiet days.
  const getDailyActivityTimeline = () => {
    const days = Array.from({ length: 14 }, (_, index) => {
      const date = new Date(activityDate);
      date.setDate(date.getDate() - (13 - index));
      return {
        key: date.toDateString(),
        day: date.toLocaleDateString('en-US', { month: 'short', day: 'numeric' }),
        applied: 0,
        viewed: 0
      };
    });
    const count = (records: ActivityRecord[], kind: 'applied' | 'viewed') => {
      for (const record of records) {
        const day = days.find(d => d.key === new Date(record.timestamp).toDateString());
        if (day) day[kind] += 1;
      }
    };
    count(appliedJobs, 'applied');
    count(recentlyViewed, 'viewed');
    return days;
  };

  const renderViewedList = (groups: { [key: string]: ActivityRecord[] }, emptyMsg: string) => {
    if (Object.keys(groups).length === 0) return <div className={styles.emptyState}>{emptyMsg}</div>;

    return (
      <div className={styles.timeline}>
        {Object.entries(groups).map(([date, records]) => (
          <div key={date} className={styles.dayGroup}>
            <h3 className={styles.dateHeader}>{date}</h3>
            <div className={styles.recordList}>
              {records.map(record => (
                <div key={record.id} className={styles.recordCard}>
                  <div className={styles.recordInfo}>
                    <CompanyLogo
                      companyName={record.companyName}
                      companyWebsite={record.companyDomain || inferCompanyWebsiteFromNameOrUrl(record.companyName, record.applyUrl)}
                      applyUrl={record.applyUrl}
                      size={40}
                    />
                    <div className={styles.recordText}>
                      <h4>
                        {record.jobId ? (
                          <Link href={`/jobs/${encodeURIComponent(record.jobId)}`}>{record.jobTitle}</Link>
                        ) : (
                          record.jobTitle
                        )}
                      </h4>
                      <p>{record.companyName}</p>
                    </div>
                  </div>
                  <time className={styles.recordTime} dateTime={new Date(record.timestamp).toISOString()}>
                    {new Date(record.timestamp).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}
                    <span>{formatDaysAgo(record.timestamp)}</span>
                  </time>
                </div>
              ))}
            </div>
          </div>
        ))}
      </div>
    );
  };

  const stats = [
    { label: 'Saved jobs', value: summaryCounts.saved },
    { label: 'Applied', value: summaryCounts.applied },
    { label: 'Interviewing', value: summaryCounts.interviewing },
    { label: 'Selected', value: summaryCounts.selected },
    { label: 'Companies tracked', value: savedCompaniesCount }
  ];

  return (
    <div className={styles.layout}>
      <nav className={styles.tabs} aria-label="Dashboard sections">
        {TABS.filter(item => !item.adminOnly || isAdmin).map(item => (
          <button
            key={item.id}
            type="button"
            ref={activeTab === item.id ? scrollTabIntoView : undefined}
            aria-current={activeTab === item.id ? 'page' : undefined}
            className={`${styles.tab} ${activeTab === item.id ? styles.activeTab : ''}`}
            onClick={() => setActiveTab(item.id)}
          >
            {item.label}
          </button>
        ))}
      </nav>

      <div className={styles.content}>
        <dl className={styles.stats}>
          {stats.map(stat => (
            <div key={stat.label}>
              <dt>{stat.label}</dt>
              <dd className={stat.value > 0 ? styles.lit : undefined}>{activityReady ? stat.value : '–'}</dd>
            </div>
          ))}
        </dl>

        {activeTab === 'applied' && <SavedSearchesPanel />}
        {isWorkspaceSection(activeTab) && (
          <AutoApplierManager
            activeSection={activeTab}
            localAppliedJobs={appliedJobs}
          />
        )}

        {!activityReady && (activeTab === 'viewed' || activeTab === 'insights') && <p role="status">Loading your activity…</p>}

        {activityReady && activeTab === 'viewed' && (
          <div>
            <h2 className={styles.sectionTitle}>Recently viewed</h2>
            {renderViewedList(viewedGroups, 'Jobs you open will be listed here.')}
          </div>
        )}

        {activityReady && activeTab === 'insights' && (
          <div className={styles.insightsGrid}>
            <section className={`${styles.chartCard} ${styles.wideChart}`}>
              <h2>Your last 14 days</h2>
              {appliedJobs.length === 0 && recentlyViewed.length === 0 ? <p className={styles.noData}>Jobs you view, save or apply to will show up here.</p> : (
                <div className={styles.chartWrapper}>
                  <ResponsiveContainer width="100%" height="100%">
                    <BarChart data={getDailyActivityTimeline()} margin={{ top: 10, right: 0, left: 0, bottom: 0 }} barGap={2}>
                      <CartesianGrid vertical={false} stroke="var(--line)" />
                      <XAxis dataKey="day" tick={{ fontSize: 12, fill: 'var(--ink-3)' }} tickLine={false} axisLine={{ stroke: 'var(--line)' }} minTickGap={16} />
                      <YAxis allowDecimals={false} width={28} tick={{ fontSize: 12, fill: 'var(--ink-3)' }} tickLine={false} axisLine={false} />
                      <Tooltip
                        cursor={{ fill: '#8fb6ff1a' }}
                        contentStyle={{ border: '1px solid var(--line)', borderRadius: 12, background: 'var(--surface-2)' }}
                        labelStyle={{ color: 'var(--ink)', fontWeight: 600 }}
                        itemStyle={{ color: 'var(--ink-2)' }}
                      />
                      <Legend formatter={value => <span style={{ color: 'var(--ink-2)' }}>{value}</span>} />
                      <Bar dataKey="viewed" name="Viewed" fill="#3987e5" radius={[4, 4, 0, 0]} maxBarSize={22} isAnimationActive={false} />
                      <Bar dataKey="applied" name="Saved or applied" fill="#d95926" radius={[4, 4, 0, 0]} maxBarSize={22} isAnimationActive={false} />
                    </BarChart>
                  </ResponsiveContainer>
                </div>
              )}
            </section>
            <BarList title="Where your applications stand" rows={appliedJobs.length ? getStageFunnelData() : []} empty="Save or apply to a job to see your progress." />
            <BarList title="Companies you view most" rows={getMostViewedCompanies()} empty="Companies show up here after you open a job." />
            <BarList title="Companies you saved or applied to" rows={getMostAppliedCompanies()} empty="Save or apply to a job to fill this in." />
            <BarList title="Campus, off-campus or global" rows={appliedJobs.length ? getDriveTypeBreakdown() : []} empty="Save or apply to a job to fill this in." />
          </div>
        )}

        {activeTab === 'contact' && (
          <ContactSupportForm />
        )}

        {activeTab === 'sync' && isAdmin && (
          <div className={styles.syncContainer}>
            <div className={styles.syncHeader}>
              <h2 className={styles.sectionTitle}>Job sync</h2>
              <button
                className={styles.syncButton}
                onClick={handleSyncJobs}
                disabled={isSyncing}
              >
                {isSyncing ? 'Syncing…' : 'Sync jobs now'}
              </button>
            </div>
            {syncError && (
              <div style={{ marginBottom: '1rem', padding: '0.75rem 1rem', borderRadius: '10px', background: 'var(--bad-soft)', color: 'var(--bad)', fontSize: '0.875rem' }}>
                {syncError}
              </div>
            )}
            {syncHealth && <section className={styles.syncLogs} aria-label="Source health">
              <h3>Source health</h3>
              <ul>
                {syncHealth.sources.map(source => <li key={source.name}>
                  <strong>{source.name}</strong>{source.enabled ? '' : ' (disabled)'} · Last success {source.lastSyncedAt ? new Date(source.lastSyncedAt).toLocaleString() : 'pending'}
                  {source.lastAttemptAt && <> · Last attempt {new Date(source.lastAttemptAt).toLocaleString()}</>}
                </li>)}
              </ul>
              <p>{syncHealth.boards.filter(board => board.consecutiveFailures === 0 && board.lastSuccessfulPollAt).length} of {syncHealth.boards.length} startup boards have completed their latest check.</p>
              {syncHealth.boards.filter(board => board.consecutiveFailures > 0).slice(0, 10).map(board =>
                <p key={board.companyName}>{board.companyName} · {board.consecutiveFailures} failed checks</p>)}
            </section>}
            <div className={styles.syncLogs}>
              {syncResult && (
                <div style={{ marginBottom: '1.5rem', padding: '1rem', background: 'var(--ok-soft)', borderRadius: '10px', border: '1px solid var(--ok-line)' }}>
                  <h3 style={{ color: 'var(--ok)', marginBottom: '0.75rem' }}>Sync complete</h3>
                  <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3, 1fr)', gap: '0.5rem', marginBottom: '1rem' }}>
                    <div style={{ textAlign: 'center', padding: '0.5rem', background: 'var(--surface)', borderRadius: '10px' }}>
                      <div style={{ fontSize: '1.5rem', fontWeight: 600, color: 'var(--link)' }}>{syncResult.fetched}</div>
                      <div style={{ fontSize: '0.8125rem', color: 'var(--ink-3)' }}>Fetched</div>
                    </div>
                    <div style={{ textAlign: 'center', padding: '0.5rem', background: 'var(--surface)', borderRadius: '10px' }}>
                      <div style={{ fontSize: '1.5rem', fontWeight: 600, color: 'var(--ok)' }}>{syncResult.created}</div>
                      <div style={{ fontSize: '0.8125rem', color: 'var(--ink-3)' }}>New Jobs</div>
                    </div>
                    <div style={{ textAlign: 'center', padding: '0.5rem', background: 'var(--surface)', borderRadius: '10px' }}>
                      <div style={{ fontSize: '1.5rem', fontWeight: 600, color: 'var(--warn)' }}>{syncResult.updated}</div>
                      <div style={{ fontSize: '0.8125rem', color: 'var(--ink-3)' }}>Updated</div>
                    </div>
                  </div>
                  {syncResult.sources?.map((s) => (
                    <div key={s.name} style={{ display: 'flex', flexWrap: 'wrap', justifyContent: 'space-between', padding: '0.4rem 0', borderTop: '1px solid var(--ok-line)', fontSize: '0.875rem' }}>
                      <span style={{ fontWeight: 600 }}>{s.name} ({s.status})</span>
                      <span style={{ color: 'var(--ok)' }}>{s.fetched} fetched · {s.created} new · {s.updated} updated · {s.expired} expired</span>
                      {s.warnings.length > 0 && <span className={styles.syncReason} style={{ flexBasis: '100%' }}>{syncReason(s.warnings.join(' | '))}</span>}
                    </div>
                  ))}
                </div>
              )}
              {syncLogs.length === 0 ? (
                <p className={styles.emptyState}>No sync logs found.</p>
              ) : (
                <div className={styles.tableWrapper}>
                  <table className={styles.syncTable}>
                    <thead>
                      <tr>
                        <th>Date</th>
                        <th>Source</th>
                        <th>Status</th>
                        <th>Fetched</th>
                        <th>Created</th>
                        <th>Updated</th>
                        <th>Skipped</th>
                        <th>Expired</th>
                      </tr>
                    </thead>
                    <tbody>
                      {syncLogs.map((log) => (
                        <tr key={log.id}>
                          <td>{new Date(log.startedAt).toLocaleString('en-US')}</td>
                          <td>
                            {log.sourceName}
                            {log.errorMessage && <p className={styles.syncReason}>{syncReason(log.errorMessage)}</p>}
                          </td>
                          <td>
                            <span className={log.status === 'SUCCESS' ? styles.statusSuccess : log.status === 'FAILED' ? styles.statusFailed : styles.statusRunning}>
                              {log.status}
                            </span>
                          </td>
                          <td>{log.fetchedCount}</td>
                          <td>{log.createdCount}</td>
                          <td>{log.updatedCount}</td>
                          <td>{log.skippedCount}</td>
                          <td>{log.expiredCount}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </div>
          </div>
        )}

        {activeTab === 'admin' && isAdmin && (
          <AdminRunnerTools />
        )}
      </div>
    </div>
  );
}

export default function DashboardClient() {
  return (
    <Sky title="Dashboard">
      <Suspense fallback={<p>Loading your dashboard…</p>}>
        <DashboardContent />
      </Suspense>
    </Sky>
  );
}
