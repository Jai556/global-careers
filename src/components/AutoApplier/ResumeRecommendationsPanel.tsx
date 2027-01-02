"use client";

import React from 'react';
import Link from 'next/link';
import {
  AlertTriangle,
  Bookmark,
  CheckCircle2,
  ExternalLink,
  HelpCircle,
  Loader2,
  RefreshCw,
  SlidersHorizontal,
  Sparkles,
  XCircle
} from 'lucide-react';
import type {
  BroadenOptions,
  MatchedJobRecommendation,
  MatchingMode,
  NarrowedOutDiagnostics,
  ResumePreferenceRecommendation,
  UserPreferenceCriteria
} from '@/lib/resume/analyzeResume';
import { EXPERIENCE_LEVEL_OPTIONS } from '@/data/preferencesCatalog';
import styles from './AutoApplierManager.module.css';

export interface SuggestionApplySelection {
  targetRoles: boolean;
  experienceLevel: boolean;
  preferredCities: boolean;
  workModes: boolean;
}

interface ResumeRecommendationsPanelProps {
  hasResumeText: boolean;
  analyzing: boolean;
  error: string | null;
  matchingMode: MatchingMode;
  onChangeMatchingMode: (mode: MatchingMode) => void;
  activePreferences: UserPreferenceCriteria;
  broaden: BroadenOptions;
  onToggleBroaden: (key: keyof BroadenOptions) => void;
  onResetBroaden: () => void;
  aiRecommendation: ResumePreferenceRecommendation | null;
  pendingSuggestion: ResumePreferenceRecommendation | null;
  suggestionSelection: SuggestionApplySelection;
  onToggleSuggestionField: (field: keyof SuggestionApplySelection) => void;
  onApplySelectedSuggestions: () => void;
  onDismissSuggestions: () => void;
  recommendedJobs: MatchedJobRecommendation[];
  diagnostics: NarrowedOutDiagnostics | null;
  onRefreshMatches: () => void;
  onAnalyzeResumeSuggestions: () => void;
  onTrackApply: (companyName: string, jobTitle: string, url: string) => void;
  onSaveJob: (companyName: string, jobTitle: string, url: string) => void;
}

function formatExperienceLabel(value: string): string {
  return EXPERIENCE_LEVEL_OPTIONS.find(opt => opt.value === value)?.label || value;
}

function formatModeLabel(mode: string): string {
  const m = mode.toLowerCase();
  if (m === 'remote') return 'Remote';
  if (m === 'hybrid') return 'Hybrid';
  return 'On-site';
}

function listsDiffer(a: string[], b: string[]): boolean {
  const norm = (xs: string[]) => Array.from(new Set(xs.map(s => s.trim().toLowerCase()).filter(Boolean))).sort().join('|');
  return norm(a) !== norm(b);
}

export default function ResumeRecommendationsPanel({
  hasResumeText,
  analyzing,
  error,
  matchingMode,
  onChangeMatchingMode,
  activePreferences,
  broaden,
  onToggleBroaden,
  onResetBroaden,
  aiRecommendation,
  pendingSuggestion,
  suggestionSelection,
  onToggleSuggestionField,
  onApplySelectedSuggestions,
  onDismissSuggestions,
  recommendedJobs,
  diagnostics,
  onRefreshMatches,
  onAnalyzeResumeSuggestions,
  onTrackApply,
  onSaveJob
}: ResumeRecommendationsPanelProps) {
  const hasAnyBroaden = Boolean(
    broaden.ignoreLocation || broaden.ignoreWorkMode || broaden.ignoreSeniority || broaden.ignoreRoles
  );

  const rolesDiffer = Boolean(
    pendingSuggestion && listsDiffer(pendingSuggestion.targetRoles, activePreferences.targetRoles)
  );
  const levelDiffers = Boolean(
    pendingSuggestion && pendingSuggestion.experienceLevel !== activePreferences.experienceLevel
  );
  const citiesDiffer = Boolean(
    pendingSuggestion &&
      pendingSuggestion.preferredCities.length > 0 &&
      listsDiffer(pendingSuggestion.preferredCities, activePreferences.preferredCities)
  );
  const modesDiffer = Boolean(
    pendingSuggestion && listsDiffer(pendingSuggestion.workModes, activePreferences.workModes)
  );
  const showSuggestionDiff = Boolean(
    pendingSuggestion && (rolesDiffer || levelDiffers || citiesDiffer || modesDiffer)
  );

  return (
    <div
      data-testid="suitability-recommendations-panel"
      style={{
        marginTop: '1.75rem',
        padding: '1.15rem',
        borderRadius: '12px',
        background: 'var(--surface-2)',
        border: '1px solid var(--line)'
      }}
    >
      {/* Header + Action Buttons */}
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', flexWrap: 'wrap', gap: '0.75rem' }}>
        <div style={{ flex: '1 1 260px' }}>
          <h4 style={{ margin: 0, fontSize: '1.125rem', fontWeight: 600, color: 'var(--ink)', display: 'flex', alignItems: 'center', gap: '0.4rem' }}>
            <Sparkles size={17} color="var(--link)" />
            Suitable Jobs &amp; Resume Suitability
          </h4>
          <p style={{ margin: '0.3rem 0 0', fontSize: '0.875rem', color: 'var(--ink-2)', lineHeight: 1.45 }}>
            Choose whether to match strictly with your selected choices only, combine your choices with resume skills, or browse broader resume-based tracks separately.
          </p>
        </div>

        <div style={{ display: 'flex', flexWrap: 'wrap', gap: '0.5rem' }}>
          <button
            type="button"
            className={styles.secondaryBtn}
            style={{ padding: '0.42rem 0.85rem', fontSize: '0.875rem', display: 'inline-flex', alignItems: 'center', gap: '0.3rem' }}
            disabled={analyzing}
            onClick={onRefreshMatches}
          >
            <RefreshCw size={13} />
            {analyzing ? 'Searching...' : 'Refresh Matches'}
          </button>

          {hasResumeText && (
            <button
              type="button"
              className={styles.secondaryBtn}
              style={{ padding: '0.42rem 0.85rem', fontSize: '0.875rem', display: 'inline-flex', alignItems: 'center', gap: '0.3rem' }}
              disabled={analyzing}
              onClick={onAnalyzeResumeSuggestions}
            >
              <Sparkles size={13} />
              Review Resume Suggestions
            </button>
          )}
        </div>
      </div>

      {/* Matching Mode Selector */}
      <div
        role="radiogroup"
        aria-label="Job Matching Mode"
        style={{
          marginTop: '0.9rem',
          display: 'grid',
          gridTemplateColumns: 'repeat(auto-fit, minmax(min(100%, 200px), 1fr))',
          gap: '0.5rem'
        }}
      >
        {(
          [
            {
              id: 'resume_and_preferences' as const,
              title: 'My Choices + Resume Fit',
              desc: 'Strictly filters by your selected role, level, work mode & locations, then scores skill alignment & gaps.'
            },
            {
              id: 'preferences_only' as const,
              title: 'My Choices Only',
              desc: 'Uses ONLY your selected roles, experience level, work modes & locations (no resume or AI influence).'
            },
            {
              id: 'resume_only' as const,
              title: 'Resume-Based Discovery',
              desc: 'Searches separately from your resume skills & inferred roles (clearly flags location & seniority gaps).'
            }
          ]
        ).map(opt => {
          const active = matchingMode === opt.id;
          const disabled = opt.id !== 'preferences_only' && !hasResumeText;
          return (
            <button
              key={opt.id}
              type="button"
              role="radio"
              aria-checked={active}
              disabled={disabled || analyzing}
              onClick={() => onChangeMatchingMode(opt.id)}
              style={{
                textAlign: 'left',
                padding: '0.65rem 0.8rem',
                borderRadius: '10px',
                border: active ? '2px solid var(--link)' : '1px solid var(--line)',
                background: active ? 'var(--accent-soft)' : disabled ? 'var(--surface-2)' : 'var(--surface)',
                color: disabled ? 'var(--ink-3)' : 'var(--ink)',
                cursor: disabled ? 'not-allowed' : 'pointer'
              }}
            >
              <div style={{ fontSize: '0.875rem', fontWeight: 600, color: active ? 'var(--link)' : 'inherit' }}>
                {opt.title}
              </div>
              <div style={{ fontSize: '0.8125rem', color: disabled ? 'var(--ink-3)' : 'var(--ink-2)', marginTop: '0.2rem', lineHeight: 1.35 }}>
                {disabled ? 'Upload or paste resume text above to enable.' : opt.desc}
              </div>
            </button>
          );
        })}
      </div>

      {/* Active Search Criteria Strip */}
      <div
        data-testid="active-search-criteria"
        style={{
          marginTop: '0.85rem',
          padding: '0.65rem 0.85rem',
          borderRadius: '10px',
          background: 'var(--surface)',
          border: '1px solid var(--line)',
          fontSize: '0.8125rem',
          color: 'var(--ink-2)',
          display: 'flex',
          flexWrap: 'wrap',
          gap: '0.45rem 0.9rem',
          alignItems: 'center'
        }}
      >
        <span style={{ fontWeight: 600, color: 'var(--ink)', display: 'inline-flex', alignItems: 'center', gap: '0.3rem' }}>
          <SlidersHorizontal size={13} color="var(--link)" /> Active Criteria:
        </span>
        {matchingMode === 'resume_only' ? (
          <span>Broad resume discovery (city &amp; work-mode filters relaxed intentionally)</span>
        ) : (
          <>
            <span>
              <strong>Level:</strong> {formatExperienceLabel(activePreferences.experienceLevel)}
              {broaden.ignoreSeniority && ' (broadened)'}
            </span>
            <span>
              <strong>Locations:</strong>{' '}
              {broaden.ignoreLocation
                ? 'Broadened (all locations)'
                : activePreferences.preferredCities.length > 0
                ? activePreferences.preferredCities.join(', ')
                : 'Any location'}
            </span>
            <span>
              <strong>Work modes:</strong>{' '}
              {broaden.ignoreWorkMode
                ? 'Broadened (all modes)'
                : activePreferences.workModes.map(formatModeLabel).join(', ')}
            </span>
            <span>
              <strong>Roles:</strong>{' '}
              {broaden.ignoreRoles
                ? 'Broadened (adjacent roles)'
                : activePreferences.targetRoles.length > 0
                ? activePreferences.targetRoles.slice(0, 3).join(', ') +
                  (activePreferences.targetRoles.length > 3 ? ` +${activePreferences.targetRoles.length - 3}` : '')
                : 'Any role'}
            </span>
          </>
        )}
        {hasAnyBroaden && (
          <button
            type="button"
            onClick={onResetBroaden}
            style={{
              border: 'none',
              background: 'transparent',
              color: 'var(--link)',
              fontWeight: 600,
              fontSize: '0.8125rem',
              textDecoration: 'underline',
              cursor: 'pointer',
              padding: 0
            }}
          >
            Reset to strict choices
          </button>
        )}
      </div>

      {/* Review Suggested Updates from Resume (never auto-overwrites manual choices!) */}
      {showSuggestionDiff && pendingSuggestion && (
        <div
          data-testid="review-suggestions-card"
          style={{
            marginTop: '0.95rem',
            padding: '0.95rem',
            borderRadius: '10px',
            background: 'var(--accent-soft)',
            border: '1px solid var(--link)'
          }}
        >
          <div style={{ fontWeight: 600, fontSize: '0.9375rem', color: 'var(--link)' }}>
            Resume Suggestions Ready for Review (Your manual choices were preserved)
          </div>
          <p style={{ margin: '0.25rem 0 0.7rem', fontSize: '0.875rem', color: 'var(--link)' }}>
            Select any suggestions you want to adopt. Nothing changes until you confirm below.
          </p>

          <div style={{ display: 'grid', gap: '0.5rem' }}>
            {levelDiffers && (
              <label style={{ display: 'flex', alignItems: 'flex-start', gap: '0.5rem', fontSize: '0.875rem', background: 'var(--surface)', padding: '0.55rem 0.7rem', borderRadius: '10px', border: '1px solid var(--line)', cursor: 'pointer' }}>
                <input
                  type="checkbox"
                  checked={suggestionSelection.experienceLevel}
                  onChange={() => onToggleSuggestionField('experienceLevel')}
                />
                <span>
                  <strong>Experience Level:</strong> Keep <em>{formatExperienceLabel(activePreferences.experienceLevel)}</em> → Replace with <strong>{formatExperienceLabel(pendingSuggestion.experienceLevel)}</strong>
                </span>
              </label>
            )}

            {rolesDiffer && (
              <label style={{ display: 'flex', alignItems: 'flex-start', gap: '0.5rem', fontSize: '0.875rem', background: 'var(--surface)', padding: '0.55rem 0.7rem', borderRadius: '10px', border: '1px solid var(--line)', cursor: 'pointer' }}>
                <input
                  type="checkbox"
                  checked={suggestionSelection.targetRoles}
                  onChange={() => onToggleSuggestionField('targetRoles')}
                />
                <span>
                  <strong>Target Roles:</strong> Keep <em>{activePreferences.targetRoles.join(', ') || 'None'}</em> → Suggest <strong>{pendingSuggestion.targetRoles.join(', ')}</strong>
                </span>
              </label>
            )}

            {citiesDiffer && (
              <label style={{ display: 'flex', alignItems: 'flex-start', gap: '0.5rem', fontSize: '0.875rem', background: 'var(--surface)', padding: '0.55rem 0.7rem', borderRadius: '10px', border: '1px solid var(--line)', cursor: 'pointer' }}>
                <input
                  type="checkbox"
                  checked={suggestionSelection.preferredCities}
                  onChange={() => onToggleSuggestionField('preferredCities')}
                />
                <span>
                  <strong>Locations:</strong> Keep <em>{activePreferences.preferredCities.join(', ') || 'Any'}</em> → Suggest <strong>{pendingSuggestion.preferredCities.join(', ')}</strong>
                </span>
              </label>
            )}

            {modesDiffer && (
              <label style={{ display: 'flex', alignItems: 'flex-start', gap: '0.5rem', fontSize: '0.875rem', background: 'var(--surface)', padding: '0.55rem 0.7rem', borderRadius: '10px', border: '1px solid var(--line)', cursor: 'pointer' }}>
                <input
                  type="checkbox"
                  checked={suggestionSelection.workModes}
                  onChange={() => onToggleSuggestionField('workModes')}
                />
                <span>
                  <strong>Work Modes:</strong> Keep <em>{activePreferences.workModes.map(formatModeLabel).join(', ')}</em> → Suggest <strong>{pendingSuggestion.workModes.map(formatModeLabel).join(', ')}</strong>
                </span>
              </label>
            )}
          </div>

          <div style={{ marginTop: '0.75rem', display: 'flex', flexWrap: 'wrap', gap: '0.55rem' }}>
            <button
              type="button"
              className={styles.primaryBtn}
              style={{ padding: '0.45rem 0.9rem', fontSize: '0.875rem' }}
              onClick={onApplySelectedSuggestions}
            >
              Apply Selected Suggestions &amp; Refresh
            </button>
            <button
              type="button"
              className={styles.secondaryBtn}
              style={{ padding: '0.45rem 0.9rem', fontSize: '0.875rem' }}
              onClick={onDismissSuggestions}
            >
              Keep My Current Choices
            </button>
          </div>
        </div>
      )}

      {/* Optional Resume Summary when available and not in Preferences Only mode */}
      {aiRecommendation && matchingMode !== 'preferences_only' && (
        <p style={{ margin: '0.8rem 0 0', fontSize: '0.875rem', color: 'var(--ink-2)', lineHeight: 1.45 }}>
          {aiRecommendation.summary} <strong>Notes:</strong> {aiRecommendation.suitabilityAdvice}
        </p>
      )}

      {/* Loading & Error Feedback */}
      {analyzing && (
        <div
          role="status"
          aria-live="polite"
          style={{
            marginTop: '0.9rem',
            padding: '0.85rem 1rem',
            borderRadius: '10px',
            background: 'var(--surface)',
            border: '1px solid var(--line)',
            color: 'var(--link)',
            fontSize: '0.875rem',
            fontWeight: 600,
            display: 'flex',
            alignItems: 'center',
            gap: '0.5rem'
          }}
        >
          <Loader2 size={16} />
          Evaluating active jobs against your current criteria...
        </div>
      )}

      {error && !analyzing && (
        <div
          role="alert"
          style={{
            marginTop: '0.9rem',
            padding: '0.85rem 1rem',
            borderRadius: '10px',
            background: 'var(--bad-soft)',
            border: '1px solid var(--bad-line)',
            color: 'var(--bad)',
            fontSize: '0.875rem',
            display: 'flex',
            justifyContent: 'space-between',
            alignItems: 'center',
            flexWrap: 'wrap',
            gap: '0.5rem'
          }}
        >
          <span>{error}</span>
          <button
            type="button"
            className={styles.secondaryBtn}
            style={{ padding: '0.35rem 0.75rem', fontSize: '0.8125rem' }}
            onClick={onRefreshMatches}
          >
            Retry Search
          </button>
        </div>
      )}

      {/* Empty State with Explicit Broaden Choices */}
      {!analyzing && !error && recommendedJobs.length === 0 && (
        <div
          data-testid="recommendations-empty-state"
          style={{
            marginTop: '1rem',
            padding: '1.15rem',
            borderRadius: '10px',
            background: 'var(--surface)',
            border: '1px dashed #8fb6ff59'
          }}
        >
          <div style={{ fontWeight: 600, fontSize: '0.9375rem', color: 'var(--ink)' }}>
            No active openings match your current selections
          </div>
          <p style={{ margin: '0.35rem 0 0.7rem', fontSize: '0.875rem', color: 'var(--ink-2)', lineHeight: 1.45 }}>
            {diagnostics ? (
              <>
                Checked {diagnostics.totalScanned} active roles without widening outside your selections:
                {diagnostics.excludedByLocation > 0 && ` ${diagnostics.excludedByLocation} outside selected locations;`}
                {diagnostics.excludedBySeniority > 0 && ` ${diagnostics.excludedBySeniority} mismatched experience level;`}
                {diagnostics.excludedByWorkMode > 0 && ` ${diagnostics.excludedByWorkMode} different work mode;`}
                {diagnostics.excludedByRole > 0 && ` ${diagnostics.excludedByRole} outside selected roles;`}
                {diagnostics.excludedByPayOrVisa > 0 && ` ${diagnostics.excludedByPayOrVisa} did not meet salary/visa filter.`}
              </>
            ) : (
              'Try explicitly broadening one constraint below or adjusting your filters above.'
            )}
          </p>

          <div style={{ display: 'flex', flexWrap: 'wrap', gap: '0.45rem' }}>
            {!broaden.ignoreLocation && activePreferences.preferredCities.length > 0 && (
              <button
                type="button"
                className={styles.secondaryBtn}
                style={{ padding: '0.4rem 0.75rem', fontSize: '0.8125rem' }}
                onClick={() => onToggleBroaden('ignoreLocation')}
              >
                Broaden Search Across All Locations
              </button>
            )}
            {!broaden.ignoreSeniority && (
              <button
                type="button"
                className={styles.secondaryBtn}
                style={{ padding: '0.4rem 0.75rem', fontSize: '0.8125rem' }}
                onClick={() => onToggleBroaden('ignoreSeniority')}
              >
                Include Other Experience Levels
              </button>
            )}
            {!broaden.ignoreWorkMode && (
              <button
                type="button"
                className={styles.secondaryBtn}
                style={{ padding: '0.4rem 0.75rem', fontSize: '0.8125rem' }}
                onClick={() => onToggleBroaden('ignoreWorkMode')}
              >
                Include All Work Modes
              </button>
            )}
            {!broaden.ignoreRoles && activePreferences.targetRoles.length > 0 && (
              <button
                type="button"
                className={styles.secondaryBtn}
                style={{ padding: '0.4rem 0.75rem', fontSize: '0.8125rem' }}
                onClick={() => onToggleBroaden('ignoreRoles')}
              >
                Include Adjacent Role Titles
              </button>
            )}
          </div>
        </div>
      )}

      {/* Ranked Job Cards with Matched / Gaps / Unknowns Breakdown */}
      {!analyzing && recommendedJobs.length > 0 && (
        <div style={{ marginTop: '1rem', display: 'flex', flexDirection: 'column', gap: '0.75rem' }}>
          <div style={{ fontSize: '0.875rem', fontWeight: 600, color: 'var(--ink)' }}>
            Matching Openings ({recommendedJobs.length})
          </div>

          {recommendedJobs.slice(0, 8).map(job => {
            const tierColors =
              job.fitTier === 'Strong Alignment'
                ? { bg: 'var(--ok-soft)', text: 'var(--ok)', border: 'var(--ok-line)' }
                : job.fitTier === 'Moderate Alignment'
                ? { bg: 'var(--accent-soft)', text: 'var(--link)', border: 'var(--link)' }
                : { bg: 'var(--warn-soft)', text: 'var(--warn)', border: 'var(--warn-line)' };

            return (
              <div
                key={job.job_id}
                data-testid={`recommended-job-card-${job.job_id}`}
                className={styles.scannedJobRow}
                style={{ alignItems: 'flex-start', flexDirection: 'column', gap: '0.65rem' }}
              >
                <div style={{ width: '100%', display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', flexWrap: 'wrap', gap: '0.5rem' }}>
                  <div style={{ flex: '1 1 240px', minWidth: 0 }}>
                    <div style={{ fontWeight: 600, fontSize: '0.9375rem', color: 'var(--ink)', display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: '0.4rem' }}>
                      <Link href={`/jobs/${encodeURIComponent(job.job_id)}`} style={{ color: 'inherit', textDecoration: 'underline' }}>
                        {job.job_title}
                      </Link>
                      <span
                        style={{
                          fontSize: '0.8125rem',
                          background: tierColors.bg,
                          color: tierColors.text,
                          border: `1px solid ${tierColors.border}`,
                          padding: '0.12rem 0.5rem',
                          borderRadius: '12px',
                          fontWeight: 600
                        }}
                      >
                        {job.scoreLabel} · {job.fitTier}
                      </span>
                      <span
                        style={{
                          fontSize: '0.8125rem',
                          background: 'var(--surface-2)',
                          color: 'var(--ink-2)',
                          padding: '0.12rem 0.45rem',
                          borderRadius: '12px',
                          fontWeight: 600
                        }}
                      >
                        {job.evidenceLevel}
                      </span>
                    </div>

                    <div style={{ fontSize: '0.875rem', color: 'var(--ink-2)', marginTop: '0.25rem', lineHeight: 1.4 }}>
                      <strong>{job.company_name}</strong> • {job.displayLocation} •{' '}
                      <strong>{job.workModeLabel}</strong> • {job.experienceRequired}
                    </div>
                  </div>

                  <div style={{ display: 'flex', gap: '0.45rem', flexWrap: 'wrap' }}>
                    <a
                      href={job.application_url}
                      target="_blank"
                      rel="noopener noreferrer"
                      onClick={() => onTrackApply(job.company_name, job.job_title, job.application_url)}
                      className={styles.primaryBtn}
                      style={{ padding: '0.38rem 0.75rem', fontSize: '0.8125rem', textDecoration: 'none' }}
                      title="Opens original job website in a new tab"
                    >
                      Apply on source <ExternalLink size={12} />
                    </a>
                    <button
                      type="button"
                      onClick={() => onSaveJob(job.company_name, job.job_title, job.application_url)}
                      className={styles.secondaryBtn}
                      style={{ padding: '0.38rem 0.75rem', fontSize: '0.8125rem', display: 'inline-flex', alignItems: 'center', gap: '0.25rem' }}
                    >
                      <Bookmark size={12} /> Save Job
                    </button>
                  </div>
                </div>

                {(job.workModeConflict || job.eligibilityRestriction) && (
                  <div
                    style={{
                      width: '100%',
                      padding: '0.45rem 0.65rem',
                      borderRadius: '10px',
                      background: 'var(--warn-soft)',
                      border: '1px solid var(--warn-line)',
                      color: 'var(--warn)',
                      fontSize: '0.8125rem',
                      display: 'flex',
                      alignItems: 'flex-start',
                      gap: '0.4rem'
                    }}
                  >
                    <AlertTriangle size={14} style={{ flexShrink: 0, marginTop: '0.1rem' }} />
                    <div>
                      {job.eligibilityRestriction && <div><strong>Eligibility:</strong> {job.eligibilityRestriction}</div>}
                      {job.workModeConflict && <div><strong>Work-mode check:</strong> {job.workModeConflict}</div>}
                    </div>
                  </div>
                )}

                {/* Scannable Matched / Gaps / Unknowns Breakdown */}
                <div
                  style={{
                    width: '100%',
                    display: 'grid',
                    gridTemplateColumns: 'repeat(auto-fit, minmax(min(100%, 195px), 1fr))',
                    gap: '0.5rem',
                    fontSize: '0.8125rem'
                  }}
                >
                  <div style={{ background: 'var(--ok-soft)', border: '1px solid var(--ok-line)', borderRadius: '10px', padding: '0.5rem 0.65rem' }}>
                    <div style={{ fontWeight: 600, color: 'var(--ok)', display: 'flex', alignItems: 'center', gap: '0.25rem', marginBottom: '0.25rem' }}>
                      <CheckCircle2 size={13} /> Matched Requirements
                    </div>
                    {job.matchedRequirements.length > 0 ? (
                      <ul style={{ margin: 0, paddingLeft: '1rem', color: 'var(--ok)', display: 'grid', gap: '0.18rem' }}>
                        {job.matchedRequirements.map((item, i) => (
                          <li key={i}>{item}</li>
                        ))}
                      </ul>
                    ) : (
                      <span style={{ color: 'var(--ok)' }}>None directly verified.</span>
                    )}
                  </div>

                  <div style={{ background: 'var(--warn-soft)', border: '1px solid var(--warn-line)', borderRadius: '10px', padding: '0.5rem 0.65rem' }}>
                    <div style={{ fontWeight: 600, color: 'var(--warn)', display: 'flex', alignItems: 'center', gap: '0.25rem', marginBottom: '0.25rem' }}>
                      <XCircle size={13} /> Gaps &amp; Restrictions
                    </div>
                    {job.gaps.length > 0 ? (
                      <ul style={{ margin: 0, paddingLeft: '1rem', color: 'var(--warn)', display: 'grid', gap: '0.18rem' }}>
                        {job.gaps.map((item, i) => (
                          <li key={i}>{item}</li>
                        ))}
                      </ul>
                    ) : (
                      <span style={{ color: 'var(--warn)' }}>No hard preference or skill gaps flagged.</span>
                    )}
                  </div>

                  <div style={{ background: 'var(--surface-2)', border: '1px solid var(--line)', borderRadius: '10px', padding: '0.5rem 0.65rem' }}>
                    <div style={{ fontWeight: 600, color: 'var(--ink-2)', display: 'flex', alignItems: 'center', gap: '0.25rem', marginBottom: '0.25rem' }}>
                      <HelpCircle size={13} /> Unknowns / Verify
                    </div>
                    {job.unknowns.length > 0 ? (
                      <ul style={{ margin: 0, paddingLeft: '1rem', color: 'var(--ink-2)', display: 'grid', gap: '0.18rem' }}>
                        {job.unknowns.map((item, i) => (
                          <li key={i}>{item}</li>
                        ))}
                      </ul>
                    ) : (
                      <span style={{ color: 'var(--ink-2)' }}>All major source fields disclosed.</span>
                    )}
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
