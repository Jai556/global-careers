"use client";

import { useRouter, useSearchParams, usePathname } from 'next/navigation';
import { useCallback } from 'react';
import { COUNTRIES } from '../../data/countries';
import { JOB_FILTER_EXPERIENCE_OPTIONS } from '../../data/preferencesCatalog';
import styles from './Filters.module.css';

export default function Filters() {
  const router = useRouter();
  const pathname = usePathname();
  const searchParams = useSearchParams();

  const createQueryString = useCallback(
    (name: string, value: string) => {
      const params = new URLSearchParams(searchParams.toString());
      params.delete('page');
      params.delete('selected');
      if (name === 'minSalary' && value) params.delete('minStipend');
      if (name === 'minStipend' && value) params.delete('minSalary');
      if (value) {
        params.set(name, value);
      } else {
        params.delete(name);
      }
      return params.toString();
    },
    [searchParams]
  );

  const currentCountry = searchParams.get('country') || '';
  const currentRemote = searchParams.get('remote') || '';
  const currentMinSalary = searchParams.get('minSalary') || '';
  const currentMinStipend = searchParams.get('minStipend') || '';
  const currentSkill = searchParams.get('skill') || '';
  const currentStartup = searchParams.get('startup') === 'true';
  const currentVisa = searchParams.get('visa') === 'true';
  const currentSalaryDisclosed = searchParams.get('salaryDisclosed') === 'true';
  const currentExp = searchParams.get('experience') || '';

  return (
    <div className={styles.filtersWrapper}>
      <h3 className={styles.title}>Filters</h3>
      
      <div className={styles.filterGroup}>
        <label className={styles.label}>Country</label>
        <select 
          className={styles.select}
          value={currentCountry}
          onChange={(e) => router.push(pathname + '?' + createQueryString('country', e.target.value))}
        >
          <option value="">All Countries</option>
          {COUNTRIES.map(c => (
            <option key={c.code} value={c.name}>{c.name}</option>
          ))}
        </select>
      </div>

      <div className={styles.filterGroup}>
        <label className={styles.label}>Work Model</label>
        <select 
          className={styles.select}
          value={currentRemote}
          onChange={(e) => router.push(pathname + '?' + createQueryString('remote', e.target.value))}
        >
          <option value="">All Types</option>
          <option value="remote">Remote Only</option>
          <option value="hybrid">Hybrid</option>
          <option value="on-site">On-site</option>
        </select>
      </div>

      <div className={styles.filterGroup}>
        <label className={styles.label}>Minimum Salary (₹ per year)</label>
        <select 
          className={styles.select}
          value={currentMinSalary}
          onChange={(e) => router.push(pathname + '?' + createQueryString('minSalary', e.target.value))}
        >
          <option value="">Any annual salary</option>
          <option value="600000">Junior SDE (₹6L+)</option>
          <option value="1500000">₹15L+</option>
          <option value="3000000">₹30L+</option>
          <option value="5000000">₹50L+</option>
          <option value="10000000">₹1Cr+</option>
        </select>
      </div>

      <div className={styles.filterGroup}>
        <label className={styles.label} htmlFor="min-stipend">Internship stipend (₹ per month)</label>
        <select id="min-stipend" className={styles.select} value={currentMinStipend}
          onChange={(e) => router.push(pathname + '?' + createQueryString('minStipend', e.target.value))}>
          <option value="">Any monthly stipend</option>
          <option value="15000">₹15,000+</option>
          <option value="25000">₹25,000+</option>
          <option value="50000">₹50,000+</option>
        </select>
      </div>

      <div className={styles.filterGroup}>
        <label className={styles.label}>Experience Level</label>
        <select 
          className={styles.select}
          value={currentExp}
          onChange={(e) => router.push(pathname + '?' + createQueryString('experience', e.target.value))}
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
            onChange={(e) => {
              router.push(pathname + '?' + createQueryString('startup', e.target.checked ? 'true' : ''));
            }}
          />
          Startups Only
        </label>
      </div>

      <div className={styles.filterGroup}>
        <label className={styles.checkboxLabel}>
          <input 
            type="checkbox" 
            checked={currentVisa}
            onChange={(e) => {
              router.push(pathname + '?' + createQueryString('visa', e.target.checked ? 'true' : ''));
            }}
          />
          Visa Sponsorship / Relocation
        </label>
      </div>

      <div className={styles.filterGroup}>
        <label className={styles.checkboxLabel}>
          <input 
            type="checkbox" 
            checked={currentSalaryDisclosed}
            onChange={(e) => {
              router.push(pathname + '?' + createQueryString('salaryDisclosed', e.target.checked ? 'true' : ''));
            }}
          />
          Disclosed Salary (INR Eq)
        </label>
      </div>

      <div className={styles.filterGroup}>
        <label className={styles.label}>Skill / Keyword</label>
        <input 
          type="text" 
          className={styles.input}
          placeholder="e.g. React, Python"
          defaultValue={currentSkill}
          onBlur={(e) => router.push(pathname + '?' + createQueryString('skill', e.target.value))}
          onKeyDown={(e) => {
            if (e.key === 'Enter') {
              router.push(pathname + '?' + createQueryString('skill', e.currentTarget.value));
            }
          }}
        />
      </div>

      <button 
        className={styles.clearBtn}
        onClick={() => router.push(pathname)}
      >
        Clear Filters
      </button>
    </div>
  );
}
