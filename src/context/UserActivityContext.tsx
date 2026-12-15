"use client";

import React, { createContext, useContext, useState, useEffect, useCallback, ReactNode } from 'react';
import { useSession } from 'next-auth/react';
import { handleStaleUnauthorized } from '@/lib/auth/clearStaleSession';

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
  addViewed: (record: Omit<ActivityRecord, 'id' | 'timestamp'>) => void;
  addApplied: (record: Omit<ActivityRecord, 'id' | 'timestamp'>) => Promise<void>;
  updateApplicationStatus: (id: string, nextStatus: string, nextDriveType?: string) => Promise<boolean>;
  refreshActivity: () => Promise<void>;
}

const UserActivityContext = createContext<UserActivityContextType | undefined>(undefined);

export function UserActivityProvider({ children }: { children: ReactNode }) {
  const { data: session, status: sessionStatus } = useSession();
  const currentUserEmail = session?.user?.email ? session.user.email.toLowerCase() : null;
  const isAuthenticated = sessionStatus === 'authenticated' && Boolean(currentUserEmail);

  const [recentlyViewed, setRecentlyViewed] = useState<ActivityRecord[]>([]);
  const [appliedJobs, setAppliedJobs] = useState<ActivityRecord[]>([]);
  const [savedCompaniesCount, setSavedCompaniesCount] = useState(0);
  const [savedCompanyNames, setSavedCompanyNames] = useState<string[]>([]);

  const hydrateFromPostgres = useCallback(async () => {
    try {
      const [viewsRes, appsRes, companiesRes] = await Promise.all([
        fetch('/api/user/views'),
        fetch('/api/user/applications'),
        fetch('/api/user/companies')
      ]);

      if (viewsRes.status === 401 || appsRes.status === 401 || companiesRes.status === 401) {
        handleStaleUnauthorized(401);
        return;
      }

      if (viewsRes.ok) {
        const viewsData = await viewsRes.json();
        const mappedViews: ActivityRecord[] = (viewsData.views || []).map((v: any) => ({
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
        const appsData = await appsRes.json();
        const mappedApps: ActivityRecord[] = (appsData.applications || []).map((a: any) => ({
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
        const compData = await companiesRes.json();
        const list = Array.isArray(compData.companies) ? compData.companies : [];
        setSavedCompaniesCount(list.length);
        setSavedCompanyNames(list.map((c: any) => String(c.companyName || '').toLowerCase()).filter(Boolean));
      }
    } catch (err) {
      console.error('[UserActivity] Failed to hydrate Postgres activity:', err);
    }
  }, []);

  useEffect(() => {
    if (sessionStatus === 'loading') return;

    if (isAuthenticated) {
      hydrateFromPostgres();
    } else {
      // Guest mode strictly uses localStorage
      try {
        const savedViewed = localStorage.getItem('recentlyViewed_guest');
        const savedApplied = localStorage.getItem('appliedJobs_guest');
        setRecentlyViewed(savedViewed ? JSON.parse(savedViewed) : []);
        setAppliedJobs(savedApplied ? JSON.parse(savedApplied) : []);
        setSavedCompaniesCount(0);
        setSavedCompanyNames([]);
      } catch {
        setRecentlyViewed([]);
        setAppliedJobs([]);
        setSavedCompaniesCount(0);
        setSavedCompanyNames([]);
      }
    }
  }, [isAuthenticated, sessionStatus, hydrateFromPostgres]);

  // Persist guest changes cleanly
  useEffect(() => {
    if (sessionStatus === 'unauthenticated') {
      localStorage.setItem('recentlyViewed_guest', JSON.stringify(recentlyViewed));
    }
  }, [recentlyViewed, sessionStatus]);

  useEffect(() => {
    if (sessionStatus === 'unauthenticated') {
      localStorage.setItem('appliedJobs_guest', JSON.stringify(appliedJobs));
    }
  }, [appliedJobs, sessionStatus]);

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
      if (
        prev.some(
          p =>
            ((record.jobId && p.jobId === record.jobId) || (record.applyUrl && p.applyUrl === record.applyUrl)) &&
            p.status !== 'QUEUED'
        )
      ) {
        return prev;
      }
      const newRecord: ActivityRecord = {
        ...record,
        source: 'MANUAL',
        status: 'SUBMITTED',
        id: `manual_${Date.now()}`,
        timestamp: Date.now()
      };
      return [newRecord, ...prev].slice(0, 50);
    });

    if (isAuthenticated) {
      try {
        const res = await fetch('/api/user/applications', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            jobId: record.jobId,
            company: record.companyName,
            title: record.jobTitle || 'Role',
            url: record.applyUrl || (record.companyDomain ? `https://${record.companyDomain}` : 'https://globalcareers.local'),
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

  return (
    <UserActivityContext.Provider
      value={{
        recentlyViewed,
        appliedJobs,
        savedCompaniesCount,
        savedCompanyNames,
        currentUserEmail,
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
