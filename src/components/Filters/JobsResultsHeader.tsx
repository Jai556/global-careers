"use client";

import React, { useState } from 'react';
import { usePathname, useSearchParams } from 'next/navigation';
import { Bookmark, Loader2, X } from 'lucide-react';
import { buildActiveFilterChips, type JobSearchParams } from '@/lib/jobSearch';
import { useEffectiveCurrency } from '@/context/CurrencyContext';
import type { DisplayCurrency } from '@/lib/currency';
import { useSearchNavigation } from './SearchContext';
import SaveSearchButton from './SaveSearchButton';
import SavedSearchesPanel from '../SavedSearches/SavedSearchesPanel';
import filterStyles from './Filters.module.css';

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
  const isSearching = searchNav?.isSearching ?? false;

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
    <div style={{ marginBottom: '1.25rem' }}>
      <div
        style={{
          display: 'flex',
          flexWrap: 'wrap',
          alignItems: 'center',
          justifyContent: 'space-between',
          gap: '0.75rem'
        }}
      >
        <div style={{ display: 'flex', alignItems: 'center', gap: '0.65rem', flexWrap: 'wrap' }}>
          <h1 style={{ fontSize: '1.35rem', fontWeight: 700, color: 'var(--color-primary)', margin: 0 }}>
            {titleOverride || `${count} ${count === 1 ? 'Job' : 'Jobs'}${company ? ` at ${company}` : ' Found'}`}
          </h1>
          {isSearching && (
            <span
              role="status"
              aria-live="polite"
              style={{
                display: 'inline-flex',
                alignItems: 'center',
                gap: '0.35rem',
                fontSize: '0.82rem',
                fontWeight: 600,
                color: '#0369a1',
                background: '#e0f2fe',
                border: '1px solid #bae6fd',
                padding: '0.2rem 0.65rem',
                borderRadius: '999px'
              }}
            >
              <Loader2 size={13} className={filterStyles.spinIcon} />
              Updating results…
            </span>
          )}
        </div>
        {showSaveSearch && (
          <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', flexWrap: 'wrap' }}>
            <SaveSearchButton onSavedOpenPanel={() => setSavedDrawerOpen(true)} />
            <button
              type="button"
              onClick={() => setSavedDrawerOpen(prev => !prev)}
              aria-expanded={savedDrawerOpen}
              style={{
                display: 'inline-flex',
                alignItems: 'center',
                gap: '0.35rem',
                padding: '0.45rem 0.8rem',
                borderRadius: '8px',
                border: '1px solid #cbd5e1',
                background: savedDrawerOpen ? '#e2e8f0' : '#ffffff',
                color: '#334155',
                fontSize: '0.82rem',
                fontWeight: 600,
                cursor: 'pointer'
              }}
            >
              <Bookmark size={14} />
              {savedDrawerOpen ? 'Hide Saved' : 'Saved Searches'}
            </button>
          </div>
        )}
      </div>

      {isSearching && (
        <div
          aria-hidden="true"
          style={{
            height: '3px',
            width: '100%',
            background: '#e2e8f0',
            borderRadius: '999px',
            overflow: 'hidden',
            marginTop: '0.65rem'
          }}
        >
          <div
            style={{
              height: '100%',
              width: '45%',
              background: '#0284c7',
              borderRadius: '999px'
            }}
          />
        </div>
      )}

      {chips.length > 0 && (
        <div
          aria-label="Applied filters"
          style={{
            display: 'flex',
            flexWrap: 'wrap',
            alignItems: 'center',
            gap: '0.45rem',
            marginTop: '0.75rem'
          }}
        >
          {chips.map(chip => (
            <span
              key={chip.key}
              style={{
                display: 'inline-flex',
                alignItems: 'center',
                gap: '0.35rem',
                background: '#f1f5f9',
                border: '1px solid #cbd5e1',
                color: '#0f172a',
                borderRadius: '999px',
                padding: '0.25rem 0.6rem',
                fontSize: '0.8rem',
                fontWeight: 500
              }}
            >
              <span>
                <strong style={{ fontWeight: 600 }}>{chip.label}:</strong> {chip.valueLabel}
              </span>
              <button
                type="button"
                aria-label={`Remove ${chip.label} filter`}
                onClick={() => removeChip(chip.key)}
                style={{
                  border: 'none',
                  background: 'transparent',
                  color: '#475569',
                  cursor: 'pointer',
                  padding: '0.1rem',
                  display: 'inline-flex',
                  alignItems: 'center'
                }}
              >
                <X size={13} />
              </button>
            </span>
          ))}
          <button
            type="button"
            onClick={clearAll}
            style={{
              border: 'none',
              background: 'transparent',
              color: '#0284c7',
              fontSize: '0.8rem',
              fontWeight: 600,
              cursor: 'pointer',
              padding: '0.25rem 0.4rem',
              textDecoration: 'underline'
            }}
          >
            Clear all filters
          </button>
        </div>
      )}

      {savedDrawerOpen && (
        <div style={{ marginTop: '1rem' }}>
          <SavedSearchesPanel />
        </div>
      )}
    </div>
  );
}
