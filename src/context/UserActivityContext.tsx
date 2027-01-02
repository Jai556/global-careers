"use client";

import React, { createContext, useContext, useState, useEffect, useCallback, useRef, ReactNode } from 'react';
import { useSession } from 'next-auth/react';
import { handleStaleUnauthorized } from '@/lib/auth/clearStaleSession';
import { recordReturnVisitIfNewDay } from '@/lib/analytics/funnelClient';
import type { ApplicationRecord, Job, TargetCompany } from '@prisma/client';

export interface ActivityRecord {
  id: string;
  companyName: string;
  companyDomain: string;
  jobId?: string;
  jobTitle?: string;
  applyUrl?: string;
  source?: string;
  status?: string;
  driveType?: string;
  notes?: string | null;
  timestamp: number;
}

interface UserActivityContextType {
  recentlyViewed: ActivityRecord[];
  appliedJobs: ActivityRecord[];
  savedCompaniesCount: number;
  savedCompanyNames: string[];
  currentUserEmail: string | null;
  /** True once saved activity has loaded, so new views are added to it instead of overwritten by it. */
  activityReady: boolean;
  addViewed: (record: Omit<ActivityRecord, 'id' | 'timestamp'>) => void;
  addApplied: (record: Omit<ActivityRecord, 'id' | 'timestamp'>) => Promise<void>;
  updateApplicationStatus: (id: string, nextStatus: string, nextDriveType?: string) => Promise<boolean>;
  refreshActivity: () => Promise<void>;
}

type SavedView = { id: string; jobId: string; viewedAt: string; job?: Pick<Job, 'company_name' | 'company_website' | 'job_title' | 'application_url'> };
type SavedApplication = Pick<ApplicationRecord, 'id' | 'company' | 'jobId' | 'title' | 'url' | 'source' | 'status' | 'driveType' | 'notes'> & { appliedAt: string };

const UserActivityContext = createContext<UserActivityContextType | undefined>(undefined);

export function UserActivityProvider({ children }: { children: ReactNode }) {
  const { data: session, status: sessionStatus } = useSession();
  const currentUserEmail = session?.user?.email ? session.user.email.toLowerCase() : null;
  const isAuthenticated = sessionStatus === 'authenticated' && Boolean(currentUserEmail);

  const [recentlyViewed, setRecentlyViewed] = useState<ActivityRecord[]>([]);
  const [appliedJobs, setAppliedJobs] = useState<ActivityRecord[]>([]);
  const [savedCompaniesCount, setSavedCompaniesCount] = useState(0);
  const [savedCompanyNames, setSavedCompanyNames] = useState<string[]>([]);
  const [activityOwner, setActivityOwner] = useState<string | null>();
  const activityRequest = useRef<AbortController | null>(null);

  useEffect(() => {
    recordReturnVisitIfNewDay();
  }, []);

  const hydrateFromPostgres = useCallback(async () => {
    const signal = activityRequest.current?.signal;
    if (!signal || signal.aborted) return;
    try {
      const [viewsRes, appsRes, companiesRes] = await Promise.all([
        fetch('/api/user/views', { signal }),
        fetch('/api/user/applications', { signal }),
        fetch('/api/user/companies', { signal })
      ]);

      if (signal?.aborted) return;

      if (viewsRes.status === 401 || appsRes.status === 401 || companiesRes.status === 401) {
        handleStaleUnauthorized(401);
        return;
      }

      if (viewsRes.ok) {
        const viewsData: { views?: SavedView[] } = await viewsRes.json();
        if (signal?.aborted) return;
        const mappedViews: ActivityRecord[] = (viewsData.views || []).map(v => ({
          id: v.id,
          companyName: v.job?.company_name || 'Company',
          companyDomain: (v.job?.company_website || '').replace(/^https?:\/\//, ''),
          jobId: v.jobId,
          jobTitle: v.job?.job_title || 'Role',
          applyUrl: v.job?.application_url,
          timestamp: new Date(v.viewedAt).getTime()
        }));
        setRecentlyViewed(mappedViews);
      }

      if (appsRes.ok) {
        const appsData: { applications?: SavedApplication[] } = await appsRes.json();
        if (signal?.aborted) return;
        const mappedApps: ActivityRecord[] = (appsData.applications || []).map(a => ({
          id: a.id,
          companyName: a.company,
          companyDomain: '',
          jobId: a.jobId,
          jobTitle: a.title,
          applyUrl: a.url,
          source: a.source,
          status: a.status,
          driveType: a.driveType || 'OFF_CAMPUS',
          notes: a.notes || null,
          timestamp: new Date(a.appliedAt).getTime()
        }));
        setAppliedJobs(mappedApps);
      }

      if (companiesRes.ok) {
        const compData: { companies?: Pick<TargetCompany, 'companyName'>[] } = await companiesRes.json();
        if (signal?.aborted) return;
        const list = Array.isArray(compData.companies) ? compData.companies : [];
        setSavedCompaniesCount(list.length);
        setSavedCompanyNames(list.map(c => String(c.companyName || '').toLowerCase()).filter(Boolean));
      }
    } catch (err) {
      if (!signal?.aborted) console.error('[UserActivity] Failed to hydrate Postgres activity:', err);
    }
  }, []);

  useEffect(() => {
    if (sessionStatus === 'loading') return;
    const request = new AbortController();
    activityRequest.current = isAuthenticated ? request : null;
    queueMicrotask(async () => {
      if (request.signal.aborted) return;
      if (isAuthenticated) {
        setRecentlyViewed([]);
        setAppliedJobs([]);
        setSavedCompaniesCount(0);
        setSavedCompanyNames([]);
        await hydrateFromPostgres();
        if (!request.signal.aborted) setActivityOwner(currentUserEmail);
        return;
      }
      function readGuestRecords(key: string): ActivityRecord[] {
        try {
          const value = JSON.parse(localStorage.getItem(key) || '[]');
          return Array.isArray(value) ? value : [];
        } catch {
          return [];
        }
      }
      setRecentlyViewed(readGuestRecords('recentlyViewed_guest'));
      setAppliedJobs(readGuestRecords('appliedJobs_guest'));
      setSavedCompaniesCount(0);
      setSavedCompanyNames([]);
      setActivityOwner(null);
    });
    return () => request.abort();
  }, [currentUserEmail, isAuthenticated, sessionStatus, hydrateFromPostgres]);

  // Persist guest changes cleanly
  useEffect(() => {
    if (sessionStatus !== 'unauthenticated' || activityOwner !== null) return;
    try { localStorage.setItem('recentlyViewed_guest', JSON.stringify(recentlyViewed)); } catch {}
  }, [activityOwner, recentlyViewed, sessionStatus]);

  useEffect(() => {
    if (sessionStatus !== 'unauthenticated' || activityOwner !== null) return;
    try { localStorage.setItem('appliedJobs_guest', JSON.stringify(appliedJobs)); } catch {}
  }, [activityOwner, appliedJobs, sessionStatus]);

  const addViewed = useCallback((record: Omit<ActivityRecord, 'id' | 'timestamp'>) => {
    setRecentlyViewed(prev => {
      const last = prev[0];
      if (last && last.companyName === record.companyName && last.jobId === record.jobId && Date.now() - last.timestamp < 60000) {
        return prev;
      }
      const newRecord: ActivityRecord = {
        ...record,
        id: `view_${Date.now()}`,
        timestamp: Date.now()
      };
      return [newRecord, ...prev.filter(item => item.jobId !== record.jobId)].slice(0, 50);
    });

    if (isAuthenticated && record.jobId) {
      fetch('/api/user/views', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ jobId: record.jobId })
      }).catch(() => {});
    }
  }, [isAuthenticated]);

  const addApplied = useCallback(async (record: Omit<ActivityRecord, 'id' | 'timestamp'>) => {
    setAppliedJobs(prev => {
      const existing = prev.find(
        p => (record.jobId && p.jobId === record.jobId) || (record.applyUrl && p.applyUrl === record.applyUrl)
      );
      if (existing && existing.status !== 'QUEUED') return prev;
      const newRecord: ActivityRecord = {
        ...existing,
        ...record,
        source: 'MANUAL',
        status: 'SUBMITTED',
        id: existing?.id ?? `manual_${Date.now()}`,
        timestamp: Date.now()
      };
      return [newRecord, ...prev.filter(p => p !== existing)];
    });

    if (isAuthenticated && (record.applyUrl || record.companyDomain)) {
      try {
        const res = await fetch('/api/user/applications', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            jobId: record.jobId,
            company: record.companyName,
            title: record.jobTitle || 'Role',
            url: record.applyUrl || `https://${record.companyDomain}`,
            status: 'SUBMITTED',
            source: 'MANUAL'
          })
        });
        if (res.ok) {
          await hydrateFromPostgres();
        }
      } catch {
        // Keep optimistic state on transient error
      }
    }
  }, [isAuthenticated, hydrateFromPostgres]);

  const updateApplicationStatus = useCallback(async (id: string, nextStatus: string, nextDriveType?: string): Promise<boolean> => {
    const cleanStatus = nextStatus ? nextStatus.toUpperCase() : undefined;
    const cleanDriveType = nextDriveType ? nextDriveType.toUpperCase() : undefined;

    setAppliedJobs(prev =>
      prev.map(item =>
        item.id === id
          ? {
              ...item,
              ...(cleanStatus ? { status: cleanStatus } : {}),
              ...(cleanDriveType ? { driveType: cleanDriveType } : {})
            }
          : item
      )
    );

    if (!isAuthenticated) {
      return true;
    }

    try {
      const res = await fetch('/api/user/applications', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          id,
          ...(cleanStatus ? { status: cleanStatus } : {}),
          ...(cleanDriveType ? { driveType: cleanDriveType } : {})
        })
      });
      if (res.ok) {
        await hydrateFromPostgres();
        return true;
      }
    } catch {
      // ignore and fall through
    }
    await hydrateFromPostgres();
    return false;
  }, [isAuthenticated, hydrateFromPostgres]);

  const showActivity = sessionStatus !== 'loading' && activityOwner === currentUserEmail;

  return (
    <UserActivityContext.Provider
      value={{
        recentlyViewed: showActivity ? recentlyViewed : [],
        appliedJobs: showActivity ? appliedJobs : [],
        savedCompaniesCount: showActivity ? savedCompaniesCount : 0,
        savedCompanyNames: showActivity ? savedCompanyNames : [],
        currentUserEmail,
        activityReady: showActivity,
        addViewed,
        addApplied,
        updateApplicationStatus,
        refreshActivity: hydrateFromPostgres
      }}
    >
      {children}
    </UserActivityContext.Provider>
  );
}

export function useUserActivity() {
  const context = useContext(UserActivityContext);
  if (context === undefined) {
    throw new Error('useUserActivity must be used within a UserActivityProvider');
  }
  return context;
}
