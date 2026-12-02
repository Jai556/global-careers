import React from 'react';
import Link from 'next/link';

export const metadata = {
  title: 'Terms of Service | Global Careers',
  description: 'Terms of Service, candidate responsibilities, and third-party job portal terms.'
};

export default function TermsOfServicePage() {
  return (
    <div style={{ maxWidth: '820px', margin: '2.5rem auto', padding: '0 1.25rem 4rem', lineHeight: 1.7, color: '#1e293b' }}>
      <h1 style={{ fontSize: '2rem', fontWeight: 800, color: '#0f172a', marginBottom: '0.5rem' }}>
        Terms of Service
      </h1>
      <p style={{ color: '#64748b', fontSize: '0.9rem', marginBottom: '2rem' }}>
        Effective Date: December 2026 • Policy Version: 2026-12-v1
      </p>

      <section style={{ marginBottom: '1.75rem' }}>
        <h2 style={{ fontSize: '1.2rem', fontWeight: 700, color: '#0f172a' }}>1. Acceptance &amp; Purpose</h2>
        <p>
          Global Careers provides public job discovery, career insights, resume parsing, and private application tracking. By creating an account, you agree to these Terms of Service and our <Link href="/privacy" style={{ color: '#0284c7' }}>Privacy Policy</Link>.
        </p>
      </section>

      <section style={{ marginBottom: '1.75rem' }}>
        <h2 style={{ fontSize: '1.2rem', fontWeight: 700, color: '#0f172a' }}>2. Candidate Truthfulness</h2>
        <p>
          You are solely responsible for verifying the accuracy and completeness of all profile details, resumes, work eligibility responses, and materials submitted to employers.
        </p>
      </section>

      <section style={{ marginBottom: '1.75rem' }}>
        <h2 style={{ fontSize: '1.2rem', fontWeight: 700, color: '#0f172a' }}>3. Third-Party Job Portals</h2>
        <p>
          Job listings link directly to employer websites and external application portals. Each application you submit on an external employer website is governed by that employer&apos;s own terms and privacy practices.
        </p>
      </section>

      <section>
        <h2 style={{ fontSize: '1.2rem', fontWeight: 700, color: '#0f172a' }}>4. Disclaimers &amp; Account Termination</h2>
        <p>
          The service is provided &ldquo;as is&rdquo; without guarantees of interview outcomes or continuous uptime. You may export your data or permanently delete your account at any time from your Dashboard Privacy &amp; Account settings.
        </p>
      </section>

      <div style={{ marginTop: '2.5rem', paddingTop: '1rem', borderTop: '1px solid #e2e8f0', display: 'flex', gap: '1.5rem', fontSize: '0.9rem' }}>
        <Link href="/privacy" style={{ color: '#0284c7', fontWeight: 600 }}>Privacy Policy</Link>
        <Link href="/dashboard" style={{ color: '#0284c7', fontWeight: 600 }}>Return to Dashboard</Link>
      </div>
    </div>
  );
}
