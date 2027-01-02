"use client";

import React, { useState } from 'react';
import { usePathname, useSearchParams } from 'next/navigation';
import { Bookmark, X } from 'lucide-react';
import { buildActiveFilterChips, type JobSearchParams } from '@/lib/jobSearch';
import { useEffectiveCurrency } from '@/context/CurrencyContext';
import type { DisplayCurrency } from '@/lib/currency';
import { useSearchNavigation } from './SearchContext';
import SaveSearchButton from './SaveSearchButton';
import SavedSearchesPanel from '../SavedSearches/SavedSearchesPanel';
import styles from './JobsResultsHeader.module.css';

interface JobsResultsHeaderProps {
  count: number;
  titleOverride?: string;
  params: JobSearchParams;
  basePath?: string;
  showSaveSearch?: boolean;
  displayCurrency?: DisplayCurrency;
  ratesToInr?: Record<string, number>;
}

export default function JobsResultsHeader({
  count,
  titleOverride,
  params,
  basePath,
  showSaveSearch = false,
  displayCurrency,
  ratesToInr
}: JobsResultsHeaderProps) {
  const pathname = usePathname();
  const searchParams = useSearchParams();
  const searchNav = useSearchNavigation();
  const [savedDrawerOpen, setSavedDrawerOpen] = useState(false);
  const { currency, ratesToInr: activeRates } = useEffectiveCurrency(displayCurrency, ratesToInr);

  const targetPath = basePath || pathname;
  const chips = buildActiveFilterChips(searchParams.size > 0 ? searchParams : params, currency, activeRates);
  const company = typeof params.company === 'string' ? params.company : '';

  const removeChip = (key: string) => {
    const next = new URLSearchParams(searchParams.toString());
    next.delete('page');
    next.delete('selected');
    next.delete(key);
    const qs = next.toString();
    const href = qs ? `${targetPath}?${qs}` : targetPath;
    searchNav?.navigateSearch(href, {
      scroll: false,
      syncSkill: key === 'skill' ? '' : undefined
    });
  };

  const clearAll = () => {
    searchNav?.navigateSearch(targetPath, { scroll: false, syncSkill: '' });
  };

  return (
    <div className={styles.header}>
      <div className={styles.headerRow}>
        <h2 className={styles.count} aria-live="polite">
          {titleOverride || `${count.toLocaleString('en-US')} ${count === 1 ? 'job' : 'jobs'}${company ? ` at ${company}` : ' found'}`}
        </h2>
        {showSaveSearch && (
          <div className={styles.actions}>
            <SaveSearchButton onSavedOpenPanel={() => setSavedDrawerOpen(true)} />
            <button
              type="button"
              className={styles.pill}
              onClick={() => setSavedDrawerOpen(prev => !prev)}
              aria-expanded={savedDrawerOpen}
            >
              <Bookmark size={15} />
              {savedDrawerOpen ? 'Hide saved searches' : 'Saved searches'}
            </button>
          </div>
        )}
      </div>

      {chips.length > 0 && (
        <div aria-label="Applied filters" role="group" className={styles.chips}>
          {chips.map(chip => (
            <button key={chip.key} type="button" className={styles.chip} aria-label={`Remove ${chip.label} filter: ${chip.valueLabel}`} onClick={() => removeChip(chip.key)}>
              {chip.valueLabel}
              <X size={14} aria-hidden="true" />
            </button>
          ))}
          <button type="button" className="text-btn" onClick={clearAll}>Clear all</button>
        </div>
      )}

      {savedDrawerOpen && <SavedSearchesPanel />}
    </div>
  );
}
