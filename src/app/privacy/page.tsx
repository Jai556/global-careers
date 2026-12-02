import React from 'react';
import Link from 'next/link';

export const metadata = {
  title: 'Privacy Policy | Global Careers',
  description: 'Data protection, DPDP Act 2023 & EU GDPR privacy disclosures for Global Careers.'
};

export default function PrivacyPolicyPage() {
  return (
    <div style={{ maxWidth: '820px', margin: '2.5rem auto', padding: '0 1.25rem 4rem', lineHeight: 1.7, color: '#1e293b' }}>
      <h1 style={{ fontSize: '2rem', fontWeight: 800, color: '#0f172a', marginBottom: '0.5rem' }}>
        Privacy Policy
      </h1>
      <p style={{ color: '#64748b', fontSize: '0.9rem', marginBottom: '2rem' }}>
        Effective Date: December 2026 • Policy Version: 2026-12-v1 • Aligned with India DPDP Act 2023 / Rules 2025 &amp; EU GDPR
      </p>

      <section style={{ marginBottom: '1.75rem' }}>
        <h2 style={{ fontSize: '1.2rem', fontWeight: 700, color: '#0f172a' }}>1. Personal Data We Collect</h2>
        <ul>
          <li><strong>Account Identity:</strong> Email address, display name, and profile avatar provided by Google sign-in.</li>
          <li><strong>Candidate Application Profile:</strong> Phone number, LinkedIn profile link, preferred application email, job role and location preferences, saved companies, and uploaded PDF resume text.</li>
          <li><strong>Activity &amp; Application History:</strong> Recently viewed roles and your tracked job applications.</li>
          <li><strong>Security Metadata:</strong> Privacy-preserving anti-abuse verification hashes used to protect platform fairness and account security.</li>
        </ul>
      </section>

      <section style={{ marginBottom: '1.75rem' }}>
        <h2 style={{ fontSize: '1.2rem', fontWeight: 700, color: '#0f172a' }}>2. Service Providers &amp; Data Handling</h2>
        <ul>
          <li><strong>Authentication &amp; Hosting:</strong> Google sign-in and encrypted cloud web infrastructure.</li>
          <li><strong>Encrypted Cloud Storage:</strong> Relational database storage and private file storage for your uploaded PDF resumes and application records.</li>
          <li><strong>AI Career Assistant (Optional):</strong> When you ask the AI Career Assistant questions about a job posting, relevant job description details and your prompt are processed strictly to answer your request.</li>
        </ul>
      </section>

      <section style={{ marginBottom: '1.75rem' }}>
        <h2 style={{ fontSize: '1.2rem', fontWeight: 700, color: '#0f172a' }}>3. Consent Controls</h2>
        <p>
          You decide independently inside your <Link href="/dashboard?tab=privacy">Privacy &amp; Account settings</Link> whether to accept the Terms of Service or allow AI Career Assistant processing, and you can withdraw permission at any time.
        </p>
      </section>

      <section style={{ marginBottom: '1.75rem' }}>
        <h2 style={{ fontSize: '1.2rem', fontWeight: 700, color: '#0f172a' }}>4. Your Rights (Access, Portability &amp; Full Erasure)</h2>
        <ul>
          <li><strong>Download Your Data:</strong> Export a complete portable JSON copy of your profile, saved companies, applications, and viewed roles at any time from Privacy &amp; Account settings.</li>
          <li><strong>Permanent Account Deletion:</strong> Permanently delete your account, application history, profile, and uploaded PDF resume in one click from Privacy &amp; Account settings.</li>
        </ul>
      </section>

      <section>
        <h2 style={{ fontSize: '1.2rem', fontWeight: 700, color: '#0f172a' }}>5. Security Safeguards</h2>
        <p>
          Every personal account endpoint requires verified authentication and isolates your records strictly to your signed-in account. We never ask for personal email inbox passwords.
        </p>
      </section>

      <div style={{ marginTop: '2.5rem', paddingTop: '1rem', borderTop: '1px solid #e2e8f0', display: 'flex', gap: '1.5rem', fontSize: '0.9rem' }}>
        <Link href="/terms" style={{ color: '#0284c7', fontWeight: 600 }}>Terms of Service</Link>
        <Link href="/dashboard" style={{ color: '#0284c7', fontWeight: 600 }}>Return to Dashboard</Link>
      </div>
    </div>
  );
}
