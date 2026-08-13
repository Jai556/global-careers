"use client";

import React, { createContext, useContext, useState, useEffect, ReactNode } from 'react';

export interface ActivityRecord {
  id: string; // unique ID for the record
  companyName: string;
  companyDomain: string;
  jobId?: string;
  jobTitle?: string;
  timestamp: number;
}

interface UserActivityContextType {
  recentlyViewed: ActivityRecord[];
  appliedJobs: ActivityRecord[];
  addViewed: (record: Omit<ActivityRecord, 'id' | 'timestamp'>) => void;
  addApplied: (record: Omit<ActivityRecord, 'id' | 'timestamp'>) => void;
}

const UserActivityContext = createContext<UserActivityContextType | undefined>(undefined);

export function UserActivityProvider({ children }: { children: ReactNode }) {
  const [recentlyViewed, setRecentlyViewed] = useState<ActivityRecord[]>([]);
  const [appliedJobs, setAppliedJobs] = useState<ActivityRecord[]>([]);

  // Load from local storage on mount
  useEffect(() => {
    const savedViewed = localStorage.getItem('recentlyViewed');
    const savedApplied = localStorage.getItem('appliedJobs');
    
    if (savedViewed) setRecentlyViewed(JSON.parse(savedViewed));
    if (savedApplied) setAppliedJobs(JSON.parse(savedApplied));
  }, []);

  // Save to local storage when state changes
  useEffect(() => {
    localStorage.setItem('recentlyViewed', JSON.stringify(recentlyViewed));
  }, [recentlyViewed]);

  useEffect(() => {
    localStorage.setItem('appliedJobs', JSON.stringify(appliedJobs));
  }, [appliedJobs]);

  const addViewed = (record: Omit<ActivityRecord, 'id' | 'timestamp'>) => {
    setRecentlyViewed(prev => {
      // Don't add if the last viewed was the exact same company/job within the last minute (debounce)
      const last = prev[0];
      if (last && last.companyName === record.companyName && last.jobId === record.jobId && Date.now() - last.timestamp < 60000) {
        return prev;
      }
      
      const newRecord = {
        ...record,
        id: Math.random().toString(36).substring(7),
        timestamp: Date.now()
      };
      
      return [newRecord, ...prev].slice(0, 50); // Keep last 50
    });
  };

  const addApplied = (record: Omit<ActivityRecord, 'id' | 'timestamp'>) => {
    setAppliedJobs(prev => {
      // Check if already applied
      if (prev.some(p => p.jobId === record.jobId)) return prev;
      
      const newRecord = {
        ...record,
        id: Math.random().toString(36).substring(7),
        timestamp: Date.now()
      };
      return [newRecord, ...prev].slice(0, 50);
    });
  };

  return (
    <UserActivityContext.Provider value={{ recentlyViewed, appliedJobs, addViewed, addApplied }}>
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
