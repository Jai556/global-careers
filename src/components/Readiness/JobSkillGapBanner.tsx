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
          background: '#eff6ff',
          border: '1px solid #bfdbfe',
          fontSize: '0.84rem',
          color: '#1e3a8a',
          display: 'flex',
          justifyContent: 'space-between',
          alignItems: 'center',
          flexWrap: 'wrap',
          gap: '0.5rem'
        }}
      >
        <span>Upload your PDF resume in Dashboard to see exact skill match &amp; missing keywords for this role.</span>
        <Link href="/dashboard?tab=profile" style={{ color: '#0284c7', fontWeight: 700, textDecoration: 'underline' }}>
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
        background: '#f8fafc',
        border: '1px solid #cbd5e1'
      }}
    >
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '0.5rem' }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: '0.45rem', fontWeight: 700, fontSize: '0.9rem', color: '#0f172a' }}>
          <Target size={16} color="#0284c7" />
          Resume Skill Fit
        </div>
        <span
          style={{
            background: gap.matchPercent >= 65 ? '#dcfce7' : '#fef3c7',
            color: gap.matchPercent >= 65 ? '#15803d' : '#b45309',
            padding: '0.18rem 0.65rem',
            borderRadius: '14px',
            fontWeight: 800,
            fontSize: '0.82rem'
          }}
        >
          {gap.matchPercent}% Skill Match
        </span>
      </div>

      {gap.matchedSkills.length > 0 && (
        <div style={{ marginTop: '0.55rem', display: 'flex', flexWrap: 'wrap', gap: '0.35rem', alignItems: 'center' }}>
          <span style={{ fontSize: '0.78rem', fontWeight: 600, color: '#065f46', display: 'inline-flex', alignItems: 'center', gap: '0.2rem' }}>
            <CheckCircle2 size={13} /> Matched:
          </span>
          {gap.matchedSkills.map(sk => (
            <span key={sk} style={{ fontSize: '0.75rem', background: '#ecfdf5', color: '#065f46', padding: '0.12rem 0.5rem', borderRadius: '12px', fontWeight: 600 }}>
              {sk}
            </span>
          ))}
        </div>
      )}

      {gap.missingSkills.length > 0 && (
        <div style={{ marginTop: '0.45rem', display: 'flex', flexWrap: 'wrap', gap: '0.35rem', alignItems: 'center' }}>
          <span style={{ fontSize: '0.78rem', fontWeight: 600, color: '#b45309', display: 'inline-flex', alignItems: 'center', gap: '0.2rem' }}>
            <AlertTriangle size={13} /> Missing / Brush Up:
          </span>
          {gap.missingSkills.map(sk => (
            <span key={sk} style={{ fontSize: '0.75rem', background: '#fffbeb', color: '#92400e', padding: '0.12rem 0.5rem', borderRadius: '12px', fontWeight: 600 }}>
              {sk}
            </span>
          ))}
        </div>
      )}
    </div>
  );
}
