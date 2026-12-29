'use client';

import React, { createContext, useContext, useTransition, useCallback, useState, useEffect, ReactNode } from 'react';
import { useRouter, useSearchParams } from 'next/navigation';
import { trackFunnelStep } from '@/lib/analytics/funnelClient';

interface SearchContextValue {
  isSearching: boolean;
  draftSkill: string;
  setDraftSkill: React.Dispatch<React.SetStateAction<string>>;
  navigateSearch: (
    href: string,
    options?: { trackSearch?: boolean; scroll?: boolean; syncSkill?: string }
  ) => void;
}

const SearchContext = createContext<SearchContextValue | undefined>(undefined);

export function SearchProvider({ children }: { children: ReactNode }) {
  const router = useRouter();
  const searchParams = useSearchParams();
  const urlSkill = searchParams.get('skill') || '';
  const [draftSkill, setDraftSkill] = useState(urlSkill);
  const [isSearching, startTransition] = useTransition();

  // Keep draft keyword aligned on browser Back/Forward history navigation
  useEffect(() => {
    const onPopState = () => {
      const next = new URLSearchParams(window.location.search).get('skill') || '';
      setDraftSkill(next);
    };
    window.addEventListener('popstate', onPopState);
    return () => window.removeEventListener('popstate', onPopState);
  }, []);

  const navigateSearch = useCallback(
    (href: string, options?: { trackSearch?: boolean; scroll?: boolean; syncSkill?: string }) => {
      if (options?.syncSkill !== undefined) {
        setDraftSkill(options.syncSkill);
      }
      if (options?.trackSearch !== false) {
        trackFunnelStep('search');
      }
      startTransition(() => {
        router.replace(href, { scroll: options?.scroll ?? false });
      });
    },
    [router]
  );

  return (
    <SearchContext.Provider value={{ isSearching, draftSkill, setDraftSkill, navigateSearch }}>
      {children}
    </SearchContext.Provider>
  );
}

export function useSearchNavigation() {
  return useContext(SearchContext);
}
