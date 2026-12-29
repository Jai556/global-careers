"use client";

import React from 'react';
import { useSearchNavigation } from './SearchContext';

export default function ResultsContainer({ children }: { children: React.ReactNode }) {
  const searchNav = useSearchNavigation();
  const isSearching = searchNav?.isSearching ?? false;

  return (
    <div
      style={{
        opacity: isSearching ? 0.62 : 1,
        transition: 'opacity 140ms ease'
      }}
      aria-busy={isSearching}
    >
      {children}
    </div>
  );
}
