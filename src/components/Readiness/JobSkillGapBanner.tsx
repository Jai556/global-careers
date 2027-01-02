"use client";

import React, { useState, useEffect } from 'react';
import Link from 'next/link';
import { useSession } from 'next-auth/react';
import { Target, CheckCircle2, AlertTriangle } from 'lucide-react';
import { computeJobSkillGap, type JobSkillGapResult } from '../../lib/resume/readinessAudit';

interface JobSkillGapBannerProps {
  jobSkills: string[];
  jobDescription: string;
}

export default function JobSkillGapBanner({ jobSkills, jobDescription }: JobSkillGapBannerProps) {
  const { data: session, status } = useSession();
  const email = session?.user?.email;
  const [result, setResult] = useState<{ email: string | null | undefined; gap: JobSkillGapResult } | null>(null);

  useEffect(() => {
    if (status !== 'authenticated') return;

    let cancelled = false;
    fetch('/api/user/profile')
      .then(res => (res.ok ? res.json() : null))
      .then(data => {
        if (cancelled || !data?.user) return;
        const result = computeJobSkillGap(jobSkills, jobDescription, data.user.resumeParsedText);
        setResult({ email, gap: result });
      })
      .catch(() => {});

    return () => {
      cancelled = true;
    };
  }, [status, email, jobSkills, jobDescription]);

  const gap = result && result.email === email ? result.gap : null;
  if (status !== 'authenticated' || !gap) return null;

  if (!gap.hasResume) {
    return (
      <div
        style={{
          marginTop: '1rem',
          padding: '0.8rem 1rem',
          borderRadius: '10px',
          background: 'var(--accent-soft)',
          border: '1px solid var(--line)',
          fontSize: '0.875rem',
          color: 'var(--link)',
          display: 'flex',
          justifyContent: 'space-between',
          alignItems: 'center',
          flexWrap: 'wrap',
          gap: '0.5rem'
        }}
      >
        <span>Upload your PDF resume in Dashboard to see exact skill match &amp; missing keywords for this role.</span>
        <Link href="/dashboard?tab=profile" style={{ color: 'var(--link)', fontWeight: 600, textDecoration: 'underline' }}>
          Upload Resume
        </Link>
      </div>
    );
  }

  return (
    <div
      style={{
        marginTop: '1rem',
        padding: '0.9rem 1rem',
        borderRadius: '10px',
        background: 'var(--surface-2)',
        border: '1px solid var(--line)'
      }}
    >
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '0.5rem' }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: '0.45rem', fontWeight: 600, fontSize: '0.9375rem', color: 'var(--ink)' }}>
          <Target size={16} color="var(--link)" />
          Resume Skill Fit
        </div>
        <span
          style={{
            background: gap.matchPercent >= 65 ? 'var(--ok-soft)' : 'var(--warn-soft)',
            color: gap.matchPercent >= 65 ? 'var(--ok)' : 'var(--warn)',
            padding: '0.18rem 0.65rem',
            borderRadius: '14px',
            fontWeight: 600,
            fontSize: '0.875rem'
          }}
        >
          {gap.matchPercent}% Skill Match
        </span>
      </div>

      {gap.matchedSkills.length > 0 && (
        <div style={{ marginTop: '0.55rem', display: 'flex', flexWrap: 'wrap', gap: '0.35rem', alignItems: 'center' }}>
          <span style={{ fontSize: '0.8125rem', fontWeight: 600, color: 'var(--ok)', display: 'inline-flex', alignItems: 'center', gap: '0.2rem' }}>
            <CheckCircle2 size={13} /> Matched:
          </span>
          {gap.matchedSkills.map(sk => (
            <span key={sk} style={{ fontSize: '0.8125rem', background: 'var(--ok-soft)', color: 'var(--ok)', padding: '0.12rem 0.5rem', borderRadius: '12px', fontWeight: 600 }}>
              {sk}
            </span>
          ))}
        </div>
      )}

      {gap.missingSkills.length > 0 && (
        <div style={{ marginTop: '0.45rem', display: 'flex', flexWrap: 'wrap', gap: '0.35rem', alignItems: 'center' }}>
          <span style={{ fontSize: '0.8125rem', fontWeight: 600, color: 'var(--warn)', display: 'inline-flex', alignItems: 'center', gap: '0.2rem' }}>
            <AlertTriangle size={13} /> Missing / Brush Up:
          </span>
          {gap.missingSkills.map(sk => (
            <span key={sk} style={{ fontSize: '0.8125rem', background: 'var(--warn-soft)', color: 'var(--warn)', padding: '0.12rem 0.5rem', borderRadius: '12px', fontWeight: 600 }}>
              {sk}
            </span>
          ))}
        </div>
      )}
    </div>
  );
}
