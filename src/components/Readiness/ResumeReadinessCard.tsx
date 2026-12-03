"use client";

import React from 'react';
import Link from 'next/link';
import { Award, CheckCircle2, AlertCircle, Sparkles } from 'lucide-react';
import type { ResumeReadinessReport } from '../../lib/resume/readinessAudit';

interface ResumeReadinessCardProps {
  report: ResumeReadinessReport | null;
}

export default function ResumeReadinessCard({ report }: ResumeReadinessCardProps) {
  if (!report) return null;

  const badgeColor =
    report.overallScore >= 80
      ? { bg: '#dcfce7', color: '#15803d', border: '#86efac' }
      : report.overallScore >= 60
      ? { bg: '#e0f2fe', color: '#0369a1', border: '#7dd3fc' }
      : { bg: '#fef3c7', color: '#b45309', border: '#fcd34d' };

  return (
    <div
      style={{
        marginTop: '1.5rem',
        padding: '1.15rem',
        borderRadius: '12px',
        background: '#ffffff',
        border: '1px solid #cbd5e1'
      }}
    >
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '0.75rem' }}>
        <div>
          <h4 style={{ margin: 0, fontSize: '1.05rem', fontWeight: 700, color: '#0f172a', display: 'flex', alignItems: 'center', gap: '0.45rem' }}>
            <Award size={18} color="#0284c7" />
            Campus &amp; Early-Career Resume Readiness
          </h4>
          <p style={{ margin: '0.25rem 0 0', fontSize: '0.82rem', color: '#64748b' }}>
            ATS completeness, quantified impact, and target-role skill coverage ({report.wordCount} words parsed).
          </p>
        </div>

        <div
          style={{
            padding: '0.45rem 0.9rem',
            borderRadius: '24px',
            background: badgeColor.bg,
            color: badgeColor.color,
            border: `1px solid ${badgeColor.border}`,
            fontWeight: 800,
            fontSize: '0.95rem'
          }}
        >
          {report.overallScore}/100 · {report.gradeLabel}
        </div>
      </div>

      <div
        style={{
          marginTop: '1rem',
          display: 'grid',
          gridTemplateColumns: 'repeat(auto-fit, minmax(150px, 1fr))',
          gap: '0.65rem'
        }}
      >
        <div style={{ background: '#f8fafc', padding: '0.65rem 0.85rem', borderRadius: '8px', border: '1px solid #e2e8f0' }}>
          <div style={{ fontSize: '0.75rem', color: '#64748b', fontWeight: 600 }}>Profile &amp; Links</div>
          <div style={{ fontSize: '1.05rem', fontWeight: 800, color: '#0f172a', marginTop: '0.15rem' }}>
            {report.breakdown.profileScore} / 25
          </div>
        </div>
        <div style={{ background: '#f8fafc', padding: '0.65rem 0.85rem', borderRadius: '8px', border: '1px solid #e2e8f0' }}>
          <div style={{ fontSize: '0.75rem', color: '#64748b', fontWeight: 600 }}>ATS &amp; Impact Metrics</div>
          <div style={{ fontSize: '1.05rem', fontWeight: 800, color: '#0f172a', marginTop: '0.15rem' }}>
            {report.breakdown.atsScore} / 25
          </div>
        </div>
        <div style={{ background: '#f8fafc', padding: '0.65rem 0.85rem', borderRadius: '8px', border: '1px solid #e2e8f0' }}>
          <div style={{ fontSize: '0.75rem', color: '#64748b', fontWeight: 600 }}>Role Skill Match</div>
          <div style={{ fontSize: '1.05rem', fontWeight: 800, color: '#0f172a', marginTop: '0.15rem' }}>
            {report.breakdown.skillMatchScore} / 50
          </div>
        </div>
      </div>

      <div style={{ marginTop: '0.9rem', display: 'flex', flexWrap: 'wrap', gap: '0.45rem' }}>
        {report.checks.map(chk => (
          <span
            key={chk.id}
            title={chk.hint}
            style={{
              display: 'inline-flex',
              alignItems: 'center',
              gap: '0.3rem',
              fontSize: '0.77rem',
              fontWeight: 600,
              padding: '0.24rem 0.58rem',
              borderRadius: '14px',
              background: chk.passed ? '#ecfdf5' : '#fef2f2',
              color: chk.passed ? '#065f46' : '#991b1b',
              border: `1px solid ${chk.passed ? '#a7f3d0' : '#fecaca'}`
            }}
          >
            {chk.passed ? <CheckCircle2 size={12} /> : <AlertCircle size={12} />}
            {chk.label}
          </span>
        ))}
      </div>

      {report.missingSkills.length > 0 && (
        <div style={{ marginTop: '0.9rem', fontSize: '0.82rem' }}>
          <span style={{ fontWeight: 700, color: '#334155' }}>Skill Gaps to Add: </span>
          <div style={{ display: 'inline-flex', flexWrap: 'wrap', gap: '0.35rem', marginTop: '0.3rem' }}>
            {report.missingSkills.map(skill => (
              <Link
                key={skill}
                href={`/jobs?skill=${encodeURIComponent(skill)}`}
                style={{
                  background: '#fffbeb',
                  color: '#92400e',
                  border: '1px solid #fde68a',
                  padding: '0.18rem 0.55rem',
                  borderRadius: '12px',
                  fontSize: '0.76rem',
                  fontWeight: 600,
                  textDecoration: 'none'
                }}
              >
                + {skill}
              </Link>
            ))}
          </div>
        </div>
      )}

      {report.actionItems.length > 0 && (
        <div style={{ marginTop: '0.9rem', background: '#f8fafc', padding: '0.75rem 0.9rem', borderRadius: '8px', border: '1px solid #e2e8f0' }}>
          <div style={{ fontSize: '0.8rem', fontWeight: 700, color: '#0369a1', display: 'flex', alignItems: 'center', gap: '0.3rem' }}>
            <Sparkles size={14} /> Next Improvements
          </div>
          <ul style={{ margin: '0.35rem 0 0', paddingLeft: '1.15rem', fontSize: '0.81rem', color: '#334155', lineHeight: 1.5 }}>
            {report.actionItems.map((item, idx) => (
              <li key={idx}>{item}</li>
            ))}
          </ul>
        </div>
      )}
    </div>
  );
}
