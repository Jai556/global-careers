"use client";

import React, { useCallback, useEffect, useRef } from 'react';
import { useRouter, useSearchParams, usePathname } from 'next/navigation';
import { Loader2, Search, SlidersHorizontal, X } from 'lucide-react';
import { COUNTRIES } from '../../data/countries';
import { WORLD_COUNTRIES } from '@/data/worldCountries';
import { saveCountry } from '@/components/Country/CountryPicker';
import { countryName, isCountryCode } from '@/lib/openTo';
import { JOB_FILTER_EXPERIENCE_OPTIONS } from '../../data/preferencesCatalog';
import {
  convertInrToTargetCurrency,
  formatCompactCurrencyAmount,
  getCurrencySymbol,
  getSalaryFilterTiers,
  type DisplayCurrency
} from '@/lib/currency';
import { useEffectiveCurrency } from '@/context/CurrencyContext';
import { useSearchNavigation } from './SearchContext';
import styles from './Filters.module.css';

export default function Filters({
  displayCurrency,
  ratesToInr,
  viewerCountry
}: {
  displayCurrency?: DisplayCurrency;
  ratesToInr?: Record<string, number>;
  viewerCountry?: string;
} = {}) {
  const router = useRouter();
  const pathname = usePathname();
  const searchParams = useSearchParams();
  const searchNav = useSearchNavigation();
  const { currency, ratesToInr: activeRates } = useEffectiveCurrency(displayCurrency, ratesToInr);
  const salaryTiers = getSalaryFilterTiers(currency, activeRates);
  const effectiveCurrencyLabel = currency === 'ORIGINAL' ? 'USD' : currency;

  const currentCountry = searchParams.get('country') || '';
  const currentRemote = searchParams.get('remote') || '';
  const currentMinSalary = searchParams.get('minSalary') || '';
  const currentMinStipend = searchParams.get('minStipend') || '';
  const currentSkill = searchParams.get('skill') || '';
  const currentStartup = searchParams.get('startup') === 'true';
  const currentVisa = searchParams.get('visa') === 'true';
  const currentSalaryDisclosed = searchParams.get('salaryDisclosed') === 'true';
  const currentOpen = (searchParams.get('open') || '').toUpperCase();
  const currentExp = searchParams.get('experience') || '';

  const [fallbackDraft, setFallbackDraft] = React.useState(currentSkill);
  const keywordValue = searchNav ? searchNav.draftSkill : fallbackDraft;
  const setKeywordValue = searchNav ? searchNav.setDraftSkill : setFallbackDraft;
  const isSearching = searchNav?.isSearching ?? false;

  const [open, setOpen] = React.useState(false);
  const activeCount = ['country', 'open', 'remote', 'minSalary', 'minStipend', 'experience', 'startup', 'visa', 'salaryDisclosed'].filter(key => searchParams.get(key)).length;

  const debounceRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const lastSubmittedSkillRef = useRef(currentSkill);

  useEffect(() => {
    return () => {
      if (debounceRef.current) clearTimeout(debounceRef.current);
    };
  }, []);

  const navigate = useCallback(
    (queryStr: string, syncSkill?: string) => {
      const target = queryStr ? `${pathname}?${queryStr}` : pathname;
      if (searchNav) {
        searchNav.navigateSearch(target, { scroll: false, syncSkill });
      } else {
        router.replace(target, { scroll: false });
      }
    },
    [pathname, router, searchNav]
  );

  const createQueryString = useCallback(
    (name: string, value: string, includeDraftSkill = true) => {
      const params = new URLSearchParams(searchParams.toString());
      params.delete('page');
      params.delete('selected');
      // Preserve in-progress typed keyword when user switches dropdowns before debounce fires
      if (includeDraftSkill && name !== 'skill') {
        const trimmedDraft = keywordValue.trim();
        if (trimmedDraft) {
          params.set('skill', trimmedDraft);
        } else {
          params.delete('skill');
        }
      }
      if (name === 'minSalary' && value) params.delete('minStipend');
      if (name === 'minStipend' && value) params.delete('minSalary');
      if (value) {
        params.set(name, value);
      } else {
        params.delete(name);
      }
      return params.toString();
    },
    [searchParams, keywordValue]
  );

  const applyFilter = useCallback(
    (name: string, value: string) => {
      if (debounceRef.current) {
        clearTimeout(debounceRef.current);
        debounceRef.current = null;
      }
      lastSubmittedSkillRef.current = keywordValue.trim();
      navigate(createQueryString(name, value));
    },
    [createQueryString, keywordValue, navigate]
  );

  const commitKeywordNow = useCallback(
    (rawValue: string) => {
      if (debounceRef.current) {
        clearTimeout(debounceRef.current);
        debounceRef.current = null;
      }
      const normalized = rawValue.trim();
      lastSubmittedSkillRef.current = normalized;
      const liveParams = new URLSearchParams(typeof window !== 'undefined' ? window.location.search : searchParams.toString());
      liveParams.delete('page');
      liveParams.delete('selected');
      if (normalized) liveParams.set('skill', normalized);
      else liveParams.delete('skill');
      navigate(liveParams.toString(), rawValue);
    },
    [navigate, searchParams]
  );

  const handleKeywordChange = (nextValue: string) => {
    setKeywordValue(nextValue);
    if (debounceRef.current) clearTimeout(debounceRef.current);
    debounceRef.current = setTimeout(() => {
      const normalized = nextValue.trim();
      if (normalized !== lastSubmittedSkillRef.current || normalized !== currentSkill.trim()) {
        lastSubmittedSkillRef.current = normalized;
        const liveParams = new URLSearchParams(typeof window !== 'undefined' ? window.location.search : searchParams.toString());
        liveParams.delete('page');
        liveParams.delete('selected');
        if (normalized) liveParams.set('skill', normalized);
        else liveParams.delete('skill');
        navigate(liveParams.toString());
      }
    }, 350);
  };

  const handleClearAll = () => {
    if (debounceRef.current) clearTimeout(debounceRef.current);
    lastSubmittedSkillRef.current = '';
    setKeywordValue('');
    navigate('', '');
  };

  return (
    <div className={styles.filtersWrapper} aria-busy={isSearching}>
      <form
        className={styles.searchSection}
        onSubmit={(e) => {
          e.preventDefault();
          commitKeywordNow(keywordValue);
        }}
      >
        <div className={styles.searchHeaderRow}>
          <label className={styles.searchHeading} htmlFor="keyword-search-input">
            Keyword
          </label>
          {isSearching && (
            <span className={styles.searchingInline} aria-live="polite">
              <Loader2 size={13} className={styles.spinIcon} /> Updating…
            </span>
          )}
        </div>
        <div className={styles.searchInputRow}>
          <Search size={16} className={styles.searchFieldIcon} aria-hidden="true" />
          <input
            id="keyword-search-input"
            type="text"
            className={styles.searchInput}
            placeholder="Skill or company"
            value={keywordValue}
            onChange={(e) => handleKeywordChange(e.target.value)}
            aria-label="Search by keyword, skill, or company"
          />
          {keywordValue && (
            <button
              type="button"
              className={styles.searchClearIconBtn}
              aria-label="Clear keyword search"
              onClick={() => {
                setKeywordValue('');
                commitKeywordNow('');
              }}
            >
              <X size={14} />
            </button>
          )}
        </div>
        <button type="submit" className={styles.searchSubmitBtn}>
          Search
        </button>
      </form>

      <button type="button" className={styles.toggle} aria-expanded={open} aria-controls="job-filters" onClick={() => setOpen(prev => !prev)}>
        <SlidersHorizontal size={17} aria-hidden="true" />
        {open ? 'Hide filters' : activeCount > 0 ? `Filters (${activeCount})` : 'Filters'}
      </button>

      <div id="job-filters" className={`${styles.fields} ${open ? styles.fieldsOpen : ''}`}>

      <div className={styles.filterGroup}>
        <label className={styles.label} htmlFor="filter-country">Country</label>
        <select
          id="filter-country"
          className={styles.select}
          value={currentCountry}
          onChange={(e) => applyFilter('country', e.target.value)}
        >
          <option value="">All Locations</option>
          {COUNTRIES.map(c => (
            <option key={c.code} value={c.name}>{c.name}</option>
          ))}
          <option value="Regional Remote">Regional Remote (Multi-country)</option>
          <option value="Worldwide">Worldwide (source-stated)</option>
        </select>
      </div>

      <div className={styles.filterGroup}>
        <label className={styles.label} htmlFor="filter-open">Open to people in</label>
        <select
          id="filter-open"
          className={styles.select}
          value={currentOpen}
          onChange={(e) => {
            if (e.target.value) saveCountry(e.target.value);
            applyFilter('open', e.target.value);
          }}
        >
          <option value="">Any country</option>
          {isCountryCode(viewerCountry) && (
            <option value={viewerCountry}>{countryName(viewerCountry)}</option>
          )}
          {WORLD_COUNTRIES.filter(([code]) => code !== viewerCountry).map(([code, name]) => (
            <option key={code} value={code}>{name}</option>
          ))}
        </select>
      </div>

      <div className={styles.filterGroup}>
        <label className={styles.label} htmlFor="filter-work-model">Work model</label>
        <select
          id="filter-work-model"
          className={styles.select}
          value={currentRemote}
          onChange={(e) => applyFilter('remote', e.target.value)}
        >
          <option value="">All Types</option>
          <option value="remote">Remote Only</option>
          <option value="hybrid">Hybrid</option>
          <option value="on-site">On-site</option>
        </select>
      </div>

      <div className={styles.filterGroup}>
        <label className={styles.label} htmlFor="filter-min-salary">
          Minimum yearly pay ({effectiveCurrencyLabel})
        </label>
        <select
          id="filter-min-salary"
          className={styles.select}
          value={currentMinSalary}
          onChange={(e) => applyFilter('minSalary', e.target.value)}
        >
          <option value="">Any annual salary</option>
          {currentMinSalary && !salaryTiers.annual.some(t => t.inrValue === currentMinSalary) && (
            <option value={currentMinSalary}>
              Active threshold ({formatCompactCurrencyAmount(
                currency === 'INR'
                  ? Number(currentMinSalary)
                  : (convertInrToTargetCurrency(Number(currentMinSalary), effectiveCurrencyLabel, activeRates) ?? Number(currentMinSalary)),
                effectiveCurrencyLabel
              )})
            </option>
          )}
          {salaryTiers.annual.map(tier => (
            <option key={tier.inrValue} value={tier.inrValue}>
              {tier.label}
            </option>
          ))}
        </select>
      </div>

      <div className={styles.filterGroup}>
        <label className={styles.label} htmlFor="min-stipend">
          Internship pay ({effectiveCurrencyLabel} / month)
        </label>
        <select
          id="min-stipend"
          className={styles.select}
          value={currentMinStipend}
          onChange={(e) => applyFilter('minStipend', e.target.value)}
        >
          <option value="">Any monthly stipend</option>
          {currentMinStipend && !salaryTiers.monthlyStipend.some(t => t.inrValue === currentMinStipend) && (
            <option value={currentMinStipend}>
              Active stipend ({getCurrencySymbol(effectiveCurrencyLabel)}{(
                currency === 'INR'
                  ? Number(currentMinStipend)
                  : (convertInrToTargetCurrency(Number(currentMinStipend), effectiveCurrencyLabel, activeRates) ?? Number(currentMinStipend))
              ).toLocaleString(effectiveCurrencyLabel === 'INR' ? 'en-IN' : 'en-US')}+)
            </option>
          )}
          {salaryTiers.monthlyStipend.map(tier => (
            <option key={tier.inrValue} value={tier.inrValue}>
              {tier.label}
            </option>
          ))}
        </select>
      </div>

      <div className={styles.filterGroup}>
        <label className={styles.label} htmlFor="filter-experience">Experience</label>
        <select
          id="filter-experience"
          className={styles.select}
          value={currentExp}
          onChange={(e) => applyFilter('experience', e.target.value)}
        >
          {JOB_FILTER_EXPERIENCE_OPTIONS.map(opt => (
            <option key={opt.value || 'all'} value={opt.value}>{opt.label}</option>
          ))}
        </select>
      </div>

      <div className={styles.filterGroup}>
        <label className={styles.checkboxLabel}>
          <input
            type="checkbox"
            checked={currentStartup}
            onChange={(e) => applyFilter('startup', e.target.checked ? 'true' : '')}
          />
          Startups only
        </label>
      </div>

      <div className={styles.filterGroup}>
        <label className={styles.checkboxLabel}>
          <input
            type="checkbox"
            checked={currentVisa}
            onChange={(e) => applyFilter('visa', e.target.checked ? 'true' : '')}
          />
          Visa or relocation help
        </label>
      </div>

      <div className={styles.filterGroup}>
        <label className={styles.checkboxLabel}>
          <input
            type="checkbox"
            checked={currentSalaryDisclosed}
            onChange={(e) => applyFilter('salaryDisclosed', e.target.checked ? 'true' : '')}
          />
          Pay is disclosed
        </label>
      </div>

      <button
        type="button"
        className={styles.clearBtn}
        onClick={handleClearAll}
      >
        Clear filters
      </button>
      </div>
    </div>
  );
}
