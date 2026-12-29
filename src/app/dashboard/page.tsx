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
import { BarChart, Bar, XAxis, YAxis, Tooltip, ResponsiveContainer, PieChart, Pie, Cell, Legend } from 'recharts';
import AutoApplierManager, { WorkspaceSection } from '../../components/AutoApplier/AutoApplierManager';
import SavedSearchesPanel from '../../components/SavedSearches/SavedSearchesPanel';
import CompanyLogo from '../../components/CompanyLogo/CompanyLogo';
import ContactSupportForm from '../../components/Contact/ContactSupportForm';
import { inferCompanyWebsiteFromNameOrUrl } from '../../lib/companyLogo';
import { getErrorMessage } from '@/lib/errorMessage';
import type { SyncRun } from '@prisma/client';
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

function isWorkspaceSection(tab: DashboardTab): tab is WorkspaceSection {
  return tab === 'profile' || tab === 'companies' || tab === 'applied' || tab === 'privacy';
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
  const { recentlyViewed, appliedJobs, savedCompaniesCount } = useUserActivity();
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
      .slice(0, 5);
  };

  const getStageFunnelData = () => [
    { stage: 'Saved', count: summaryCounts.saved },
    { stage: 'Applied', count: summaryCounts.applied },
    { stage: 'Interview', count: summaryCounts.interviewing },
    { stage: 'Selected', count: summaryCounts.selected },
    { stage: 'Review', count: summaryCounts.needsReview }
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
      .map(([key, count]) => ({ drive: labels[key] || key, count }));
  };

  const getDailyActivityTimeline = () => {
    const daysMap: Record<string, { day: string; applied: number; viewed: number; ts: number }> = {};
    const cutoff = activityDate - 14 * 24 * 60 * 60 * 1000;

    const addPoint = (ts: number, kind: 'applied' | 'viewed') => {
      if (!Number.isFinite(ts) || ts < cutoff) return;
      const d = new Date(ts);
      const dayKey = d.toISOString().slice(0, 10);
      if (!daysMap[dayKey]) {
        daysMap[dayKey] = {
          day: d.toLocaleDateString('en-US', { month: 'short', day: 'numeric' }),
          applied: 0,
          viewed: 0,
          ts: new Date(dayKey).getTime()
        };
      }
      daysMap[dayKey][kind] += 1;
    };

    appliedJobs.forEach(r => addPoint(r.timestamp, 'applied'));
    recentlyViewed.forEach(r => addPoint(r.timestamp, 'viewed'));

    return Object.values(daysMap).sort((a, b) => a.ts - b.ts);
  };

  const COLORS = ['#2563eb', '#059669', '#d97706', '#dc2626', '#7c3aed'];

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
                      className={styles.recordLogo}
                    />
                    <div>
                      <h4 className={styles.recordCompany}>
                        {record.jobId ? (
                          <Link href={`/jobs/${record.jobId}`} style={{ color: 'inherit', textDecoration: 'underline' }}>
                            {record.companyName}
                          </Link>
                        ) : (
                          record.companyName
                        )}
                      </h4>
                      <p className={styles.recordRole}>{record.jobTitle}</p>
                    </div>
                  </div>
                  <div className={styles.recordTime} style={{ textAlign: 'right' }}>
                    <div>{new Date(record.timestamp).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}</div>
                    <div style={{ fontSize: '0.76rem', color: '#0284c7', fontWeight: 600 }}>{formatDaysAgo(record.timestamp)}</div>
                  </div>
                </div>
              ))}
            </div>
          </div>
        ))}
      </div>
    );
  };

  return (
    <>
      <div className={styles.kpiGrid}>
        <div className={styles.kpiCard}>
          <div className={`${styles.kpiValue} ${styles.kpiValueAccent}`}>{savedCompaniesCount}</div>
          <div className={styles.kpiLabel}>Tracked Companies</div>
        </div>
        <div className={styles.kpiCard}>
          <div className={styles.kpiValue}>{summaryCounts.saved}</div>
          <div className={styles.kpiLabel}>Saved Jobs</div>
        </div>
        <div className={styles.kpiCard}>
          <div className={styles.kpiValue}>{summaryCounts.applied}</div>
          <div className={styles.kpiLabel}>Total Applied</div>
        </div>
        <div className={styles.kpiCard}>
          <div className={styles.kpiValue}>{summaryCounts.interviewing}</div>
          <div className={styles.kpiLabel}>Interviewing</div>
        </div>
        <div className={styles.kpiCard}>
          <div className={`${styles.kpiValue} ${styles.kpiValueSuccess}`}>{summaryCounts.selected}</div>
          <div className={styles.kpiLabel}>Got Selected</div>
        </div>
      </div>

      <div className={styles.tabs}>
        <button className={`${styles.tab} ${activeTab === 'profile' ? styles.activeTab : ''}`} onClick={() => setActiveTab('profile')}>
          Profile &amp; Resume
        </button>
        <button className={`${styles.tab} ${activeTab === 'companies' ? styles.activeTab : ''}`} onClick={() => setActiveTab('companies')}>
          Saved &amp; Target Companies
        </button>
        <button className={`${styles.tab} ${activeTab === 'applied' ? styles.activeTab : ''}`} onClick={() => setActiveTab('applied')}>
          Saved &amp; Applications
        </button>
        <button className={`${styles.tab} ${activeTab === 'viewed' ? styles.activeTab : ''}`} onClick={() => setActiveTab('viewed')}>
          Recently Viewed
        </button>
        <button className={`${styles.tab} ${activeTab === 'insights' ? styles.activeTab : ''}`} onClick={() => setActiveTab('insights')}>
          Insights
        </button>
        <button className={`${styles.tab} ${activeTab === 'privacy' ? styles.activeTab : ''}`} onClick={() => setActiveTab('privacy')}>
          Account &amp; Data
        </button>
        <button className={`${styles.tab} ${activeTab === 'contact' ? styles.activeTab : ''}`} onClick={() => setActiveTab('contact')}>
          Contact / Report Bug
        </button>
        {isAdmin && (
          <>
            <button className={`${styles.tab} ${activeTab === 'sync' ? styles.activeTab : ''}`} onClick={() => setActiveTab('sync')}>
              Ingestion Sync
            </button>
            <button className={`${styles.tab} ${activeTab === 'admin' ? styles.activeTab : ''}`} onClick={() => setActiveTab('admin')}>
              Admin Tools
            </button>
          </>
        )}
      </div>

      <div className={styles.content}>
        {activeTab === 'applied' && <SavedSearchesPanel />}
        {isWorkspaceSection(activeTab) && (
          <AutoApplierManager
            activeSection={activeTab}
            localAppliedJobs={appliedJobs}
          />
        )}

        {activeTab === 'viewed' && (
          <div>
            <h2 className={styles.sectionTitle}>Recently Viewed Jobs</h2>
            {renderViewedList(viewedGroups, "You haven't viewed any jobs yet.")}
          </div>
        )}

        {activeTab === 'insights' && (
          <div className={styles.insightsGrid}>
            <div className={styles.chartCard}>
              <h3>Application Pipeline &amp; Outcomes</h3>
              {appliedJobs.length === 0 ? <p className={styles.emptyState}>No application data yet. Apply or save a job to see progress.</p> : (
                <div className={styles.chartWrapper}>
                  <ResponsiveContainer width="100%" height="100%">
                    <BarChart data={getStageFunnelData()} margin={{ top: 15, right: 15, left: 0, bottom: 5 }}>
                      <XAxis dataKey="stage" tick={{ fontSize: 12 }} />
                      <YAxis allowDecimals={false} width={32} />
                      <Tooltip />
                      <Bar dataKey="count" fill="#059669" radius={[4, 4, 0, 0]} />
                    </BarChart>
                  </ResponsiveContainer>
                </div>
              )}
            </div>

            <div className={styles.chartCard}>
              <h3>Daily Activity (Last 14 Days)</h3>
              {appliedJobs.length === 0 && recentlyViewed.length === 0 ? <p className={styles.emptyState}>No recent activity yet.</p> : (
                <div className={styles.chartWrapper}>
                  <ResponsiveContainer width="100%" height="100%">
                    <BarChart data={getDailyActivityTimeline()} margin={{ top: 15, right: 15, left: 0, bottom: 5 }}>
                      <XAxis dataKey="day" tick={{ fontSize: 11 }} />
                      <YAxis allowDecimals={false} width={32} />
                      <Tooltip />
                      <Legend />
                      <Bar dataKey="viewed" name="Viewed" fill="#94a3b8" radius={[4, 4, 0, 0]} />
                      <Bar dataKey="applied" name="Applied / Saved" fill="#2563eb" radius={[4, 4, 0, 0]} />
                    </BarChart>
                  </ResponsiveContainer>
                </div>
              )}
            </div>

            <div className={styles.chartCard}>
              <h3>Most Viewed Companies</h3>
              {recentlyViewed.length === 0 ? <p className={styles.emptyState}>No data yet.</p> : (
                <div className={styles.chartWrapper}>
                  <ResponsiveContainer width="100%" height="100%">
                    <BarChart data={getMostViewedCompanies()} margin={{ top: 15, right: 15, left: 0, bottom: 5 }}>
                      <XAxis dataKey="name" tick={{ fontSize: 11 }} />
                      <YAxis allowDecimals={false} width={32} />
                      <Tooltip />
                      <Bar dataKey="count" fill="#2563eb" radius={[4, 4, 0, 0]} />
                    </BarChart>
                  </ResponsiveContainer>
                </div>
              )}
            </div>

            <div className={styles.chartCard}>
              <h3>Top Applied Companies</h3>
              {appliedJobs.length === 0 ? <p className={styles.emptyState}>No data yet.</p> : (
                <div className={styles.chartWrapper}>
                  <ResponsiveContainer width="100%" height="100%">
                    <PieChart>
                      <Pie
                        data={getMostAppliedCompanies()}
                        cx="50%"
                        cy="46%"
                        outerRadius={72}
                        fill="#8884d8"
                        dataKey="count"
                        nameKey="name"
                      >
                        {getMostAppliedCompanies().map((entry, index) => (
                          <Cell key={`cell-${index}`} fill={COLORS[index % COLORS.length]} />
                        ))}
                      </Pie>
                      <Tooltip />
                      <Legend wrapperStyle={{ fontSize: '12px' }} />
                    </PieChart>
                  </ResponsiveContainer>
                </div>
              )}
            </div>

            <div className={styles.chartCard}>
              <h3>Campus vs Off-Campus vs Global</h3>
              {appliedJobs.length === 0 ? <p className={styles.emptyState}>No application data yet.</p> : (
                <div className={styles.chartWrapper}>
                  <ResponsiveContainer width="100%" height="100%">
                    <BarChart data={getDriveTypeBreakdown()} margin={{ top: 15, right: 15, left: 0, bottom: 5 }}>
                      <XAxis dataKey="drive" tick={{ fontSize: 12 }} />
                      <YAxis allowDecimals={false} width={32} />
                      <Tooltip />
                      <Bar dataKey="count" fill="#7c3aed" radius={[4, 4, 0, 0]} />
                    </BarChart>
                  </ResponsiveContainer>
                </div>
              )}
            </div>
          </div>
        )}

        {activeTab === 'contact' && (
          <ContactSupportForm />
        )}

        {activeTab === 'sync' && isAdmin && (
          <div className={styles.syncContainer}>
            <div className={styles.syncHeader}>
              <h2 className={styles.sectionTitle}>Job Ingestion Sync</h2>
              <button
                className={styles.syncButton}
                onClick={handleSyncJobs}
                disabled={isSyncing}
              >
                {isSyncing ? 'Syncing...' : 'Trigger Ingestion'}
              </button>
            </div>
            {syncError && (
              <div style={{ marginBottom: '1rem', padding: '0.75rem 1rem', borderRadius: '8px', background: '#fee2e2', color: '#991b1b', fontSize: '0.88rem' }}>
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
                <div style={{ marginBottom: '1.5rem', padding: '1rem', background: '#f0fdf4', borderRadius: '8px', border: '1px solid #bbf7d0' }}>
                  <h3 style={{ color: '#166534', marginBottom: '0.75rem' }}>Sync Complete</h3>
                  <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3, 1fr)', gap: '0.5rem', marginBottom: '1rem' }}>
                    <div style={{ textAlign: 'center', padding: '0.5rem', background: 'white', borderRadius: '6px' }}>
                      <div style={{ fontSize: '1.5rem', fontWeight: 700, color: '#2563eb' }}>{syncResult.fetched}</div>
                      <div style={{ fontSize: '0.75rem', color: '#6b7280' }}>Fetched</div>
                    </div>
                    <div style={{ textAlign: 'center', padding: '0.5rem', background: 'white', borderRadius: '6px' }}>
                      <div style={{ fontSize: '1.5rem', fontWeight: 700, color: '#059669' }}>{syncResult.created}</div>
                      <div style={{ fontSize: '0.75rem', color: '#6b7280' }}>New Jobs</div>
                    </div>
                    <div style={{ textAlign: 'center', padding: '0.5rem', background: 'white', borderRadius: '6px' }}>
                      <div style={{ fontSize: '1.5rem', fontWeight: 700, color: '#d97706' }}>{syncResult.updated}</div>
                      <div style={{ fontSize: '0.75rem', color: '#6b7280' }}>Updated</div>
                    </div>
                  </div>
                  {syncResult.sources?.map((s) => (
                    <div key={s.name} style={{ display: 'flex', justifyContent: 'space-between', padding: '0.4rem 0', borderTop: '1px solid #dcfce7', fontSize: '0.85rem' }}>
                      <span style={{ fontWeight: 600 }}>{s.name} ({s.status})</span>
                      <span style={{ color: '#166534' }}>{s.fetched} fetched · {s.created} new · {s.updated} updated · {s.expired} expired</span>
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
                          <td>{log.sourceName}</td>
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
    </>
  );
}

export default function Dashboard() {
  return (
    <div className={`container ${styles.dashboardContainer}`}>
      <Suspense fallback={<div className={styles.emptyState}>Loading Dashboard...</div>}>
        <DashboardContent />
      </Suspense>
    </div>
  );
}
