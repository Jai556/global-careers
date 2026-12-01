"use client";

import React, { Suspense, useState, useEffect } from 'react';
import { useSearchParams } from 'next/navigation';
import { useUserActivity, ActivityRecord } from '../../context/UserActivityContext';
import styles from './dashboard.module.css';
import { BarChart, Bar, XAxis, YAxis, Tooltip, ResponsiveContainer, PieChart, Pie, Cell } from 'recharts';
import AutoApplierManager from '../../components/AutoApplier/AutoApplierManager';
import CompanyLogo from '../../components/CompanyLogo/CompanyLogo';

function DashboardContent() {
  const searchParams = useSearchParams();
  const [activeTab, setActiveTab] = useState<'auto-applier' | 'applied' | 'viewed' | 'insights' | 'sync'>('auto-applier');
  const [syncLogs, setSyncLogs] = useState<any[]>([]);
  const [isSyncing, setIsSyncing] = useState(false);
  const [syncResult, setSyncResult] = useState<any>(null);
  
  const { recentlyViewed, appliedJobs } = useUserActivity();

  useEffect(() => {
    const tab = searchParams.get('tab');
    if (tab === 'auto-applier' || tab === 'applied' || tab === 'viewed' || tab === 'insights' || tab === 'sync') {
      setActiveTab(tab as any);
    }
  }, [searchParams]);

  useEffect(() => {
    if (activeTab === 'sync') {
      fetch('/api/cron/sync-logs').then(res => res.json()).then(data => {
        if (Array.isArray(data)) setSyncLogs(data);
      }).catch(console.error);
    }
  }, [activeTab]);

  const handleSyncJobs = async () => {
    setIsSyncing(true);
    setSyncResult(null);
    try {
      const res = await fetch('/api/admin/sync', { method: 'POST' });
      const data = await res.json();
      if (res.ok) {
        setSyncResult(data);
        // Refresh logs
        const logsRes = await fetch('/api/cron/sync-logs');
        const logsData = await logsRes.json();
        if (Array.isArray(logsData)) setSyncLogs(logsData);
      } else {
        alert(`Sync Failed: ${data.error || 'Unknown error'}`);
      }
    } catch (e: any) {
      alert(`Error triggering sync: ${e.message}`);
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
  const appliedGroups = groupRecords(appliedJobs);

  const getMostViewedCompanies = () => {
    const counts: { [key: string]: number } = {};
    recentlyViewed.forEach(r => {
      counts[r.companyName] = (counts[r.companyName] || 0) + 1;
    });
    return Object.entries(counts)
      .map(([name, count]) => ({ name, count }))
      .sort((a, b) => b.count - a.count)
      .slice(0, 5);
  };

  const getMostAppliedRoles = () => {
    const counts: { [key: string]: number } = {};
    appliedJobs.forEach(r => {
      if (!r.jobTitle) return;
      counts[r.jobTitle] = (counts[r.jobTitle] || 0) + 1;
    });
    return Object.entries(counts)
      .map(([name, count]) => ({ name, count }))
      .sort((a, b) => b.count - a.count)
      .slice(0, 5);
  };

  const COLORS = ['#2563eb', '#059669', '#d97706', '#dc2626', '#7c3aed'];

  const renderList = (groups: { [key: string]: ActivityRecord[] }, emptyMsg: string) => {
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
                      companyWebsite={record.companyDomain}
                      size={40}
                      className={styles.recordLogo}
                    />
                    <div>
                      <h4 className={styles.recordCompany}>{record.companyName}</h4>
                      <p className={styles.recordRole}>{record.jobTitle}</p>
                    </div>
                  </div>
                  <div className={styles.recordTime}>
                    {new Date(record.timestamp).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}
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
      <div className={styles.tabs}>
        <button className={`${styles.tab} ${activeTab === 'auto-applier' ? styles.activeTab : ''}`} onClick={() => setActiveTab('auto-applier')}>⚡ Auto-Applier</button>
        <button className={`${styles.tab} ${activeTab === 'viewed' ? styles.activeTab : ''}`} onClick={() => setActiveTab('viewed')}>Recently Viewed</button>
        <button className={`${styles.tab} ${activeTab === 'applied' ? styles.activeTab : ''}`} onClick={() => setActiveTab('applied')}>Applied Jobs</button>
        <button className={`${styles.tab} ${activeTab === 'insights' ? styles.activeTab : ''}`} onClick={() => setActiveTab('insights')}>Graph Insights</button>
        <button className={`${styles.tab} ${activeTab === 'sync' ? styles.activeTab : ''}`} onClick={() => setActiveTab('sync')}>Admin Sync</button>
      </div>

      <div className={styles.content}>
        {activeTab === 'auto-applier' && (
          <AutoApplierManager />
        )}

        {activeTab === 'viewed' && (
          <div>
            <h2 className={styles.sectionTitle}>Recently Viewed Companies</h2>
            {renderList(viewedGroups, "You haven't viewed any jobs yet.")}
          </div>
        )}

        {activeTab === 'applied' && (
          <div>
            <h2 className={styles.sectionTitle}>Applied Companies</h2>
            {renderList(appliedGroups, "You haven't applied to any jobs yet.")}
          </div>
        )}

        {activeTab === 'insights' && (
          <div className={styles.insightsGrid}>
            <div className={styles.chartCard}>
              <h3>Most Viewed Companies</h3>
              {recentlyViewed.length === 0 ? <p className={styles.emptyState}>No data yet.</p> : (
                <div className={styles.chartWrapper}>
                  <ResponsiveContainer width="100%" height="100%">
                    <BarChart data={getMostViewedCompanies()} margin={{ top: 20, right: 30, left: 20, bottom: 5 }}>
                      <XAxis dataKey="name" tick={{ fontSize: 12 }} />
                      <YAxis />
                      <Tooltip />
                      <Bar dataKey="count" fill="#2563eb" radius={[4, 4, 0, 0]} />
                    </BarChart>
                  </ResponsiveContainer>
                </div>
              )}
            </div>

            <div className={styles.chartCard}>
              <h3>Most Applied Roles</h3>
              {appliedJobs.length === 0 ? <p className={styles.emptyState}>No data yet.</p> : (
                <div className={styles.chartWrapper}>
                  <ResponsiveContainer width="100%" height="100%">
                    <PieChart>
                      <Pie
                        data={getMostAppliedRoles()}
                        cx="50%"
                        cy="50%"
                        outerRadius={80}
                        fill="#8884d8"
                        dataKey="count"
                        label={({ name, percent }) => `${name} ${((percent || 0) * 100).toFixed(0)}%`}
                      >
                        {getMostAppliedRoles().map((entry, index) => (
                          <Cell key={`cell-${index}`} fill={COLORS[index % COLORS.length]} />
                        ))}
                      </Pie>
                      <Tooltip />
                    </PieChart>
                  </ResponsiveContainer>
                </div>
              )}
            </div>
          </div>
        )}

        {activeTab === 'sync' && (
          <div className={styles.syncContainer}>
            <div className={styles.syncHeader}>
              <h2 className={styles.sectionTitle}>Job Sync Pipeline</h2>
              <button 
                className={styles.syncButton} 
                onClick={handleSyncJobs}
                disabled={isSyncing}
              >
                {isSyncing ? 'Syncing...' : 'Trigger Sync'}
              </button>
            </div>
            <div className={styles.syncLogs}>
              {syncResult && (
                <div style={{ marginBottom: '1.5rem', padding: '1rem', background: '#f0fdf4', borderRadius: '8px', border: '1px solid #bbf7d0' }}>
                  <h3 style={{ color: '#166534', marginBottom: '0.75rem' }}>✅ Sync Complete!</h3>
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
                  {syncResult.sources?.map((s: any) => (
                    <div key={s.name} style={{ display: 'flex', justifyContent: 'space-between', padding: '0.4rem 0', borderTop: '1px solid #dcfce7', fontSize: '0.85rem' }}>
                      <span style={{ fontWeight: 600 }}>{s.name}</span>
                      <span style={{ color: '#166534' }}>{s.fetched} fetched · {s.created} new · {s.updated} updated</span>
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
