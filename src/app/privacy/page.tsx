import React from 'react';
import Link from 'next/link';

export const metadata = {
  title: 'Privacy Policy | Global Careers',
  description: 'Data protection, resume storage, AI processing, retention, deletion, DPDP Act 2023 & EU GDPR privacy disclosures for Global Careers.'
};

export default function PrivacyPolicyPage() {
  return (
    <div style={{ maxWidth: '820px', margin: '2.5rem auto', padding: '0 1.25rem 4rem', lineHeight: 1.7, color: '#1e293b' }}>
      <h1 style={{ fontSize: '2rem', fontWeight: 800, color: '#0f172a', marginBottom: '0.5rem' }}>
        Privacy Policy
      </h1>
      <p style={{ color: '#64748b', fontSize: '0.9rem', marginBottom: '2rem' }}>
        Effective Date: December 2026 • Policy Version: 2026-12-v2 • Aligned with India DPDP Act 2023 / Rules 2025 &amp; EU GDPR
      </p>

      <section style={{ marginBottom: '1.75rem' }}>
        <h2 style={{ fontSize: '1.2rem', fontWeight: 700, color: '#0f172a' }}>1. Personal Data We Collect</h2>
        <ul>
          <li><strong>Account Identity:</strong> Email address, display name, and profile avatar provided by Google sign-in.</li>
          <li><strong>Candidate Profile &amp; Resume Data:</strong> Optional phone number, GitHub/LinkedIn/portfolio URLs, preferred application email, job role &amp; location preferences, saved companies, saved searches, uploaded PDF resume (up to 5 MB), and extracted plaintext (up to 20,000 characters).</li>
          <li><strong>Activity &amp; Application History:</strong> Recently viewed roles and jobs you bookmark (&quot;Save Job&quot;) or mark as applied.</li>
          <li><strong>Security Metadata:</strong> Privacy-preserving anti-abuse verification hashes used to protect platform fairness and account security.</li>
        </ul>
      </section>

      <section style={{ marginBottom: '1.75rem' }}>
        <h2 style={{ fontSize: '1.2rem', fontWeight: 700, color: '#0f172a' }}>2. Resume Storage, AI Processing &amp; Retention</h2>
        <ul>
          <li><strong>Private Resume File Storage:</strong> Uploaded PDF resumes are saved in private Cloudflare R2 object storage under your account key (<code>resumes/&lt;userId&gt;/</code>), while extracted plaintext, skills, and links (<code>pdf-parse</code> / <code>pdf-lib</code>) are stored in our PostgreSQL database. Uploading a PDF does not call external LLMs.</li>
          <li><strong>AI Processing (On Request / Consent):</strong> When you explicitly request role fit recommendations or ask the AI Career Assistant questions about a posting, up to 6,000 characters of your extracted resume text and relevant job details are processed by our configured AI provider (Google Gemini or Hugging Face fallback, or deterministic local matching if AI providers are unavailable).</li>
          <li><strong>Anonymous Aggregate Funnel Counts &amp; Web Analytics:</strong> To measure search quality without user profiling, we record aggregate daily UTC counts of funnel steps (<code>search</code>, <code>detail</code>, <code>apply</code>, <code>save</code>, <code>return</code>) without cookies, IP addresses, user IDs, or personal search terms (honoring <code>DNT</code> and <code>GPC</code>), alongside cookieless Vercel Web Analytics for aggregate pageview and referral traffic counts.</li>
          <li><strong>Functional Display Currency Preference:</strong> To show estimated salary conversions in your region’s currency (detected from CDN country headers or your chosen switcher setting), an optional non-tracking cookie (<code>gc_currency</code>) stores only your currency code (e.g. <code>USD</code>, <code>INR</code>, <code>SGD</code>).</li>
          <li><strong>Retention Schedule:</strong> Resume PDFs, parsed text, saved searches, and tracked applications remain until you replace your resume, remove saved items, or delete your account.</li>
        </ul>
      </section>

      <section style={{ marginBottom: '1.75rem' }}>
        <h2 style={{ fontSize: '1.2rem', fontWeight: 700, color: '#0f172a' }}>3. Opt-In Alerts &amp; Consent Controls</h2>
        <p>
          Job notifications and saved-search alerts are strictly opt-in and stay disabled by default (<code>alertsEnabled = false</code>) until you explicitly enable them in your preferences or saved searches. You also manage AI Assistant and automation consent inside <Link href="/dashboard?tab=privacy">Privacy &amp; Account settings</Link> and can withdraw consent at any time.
        </p>
      </section>

      <section style={{ marginBottom: '1.75rem' }}>
        <h2 style={{ fontSize: '1.2rem', fontWeight: 700, color: '#0f172a' }}>4. Your Rights (Access, Portability &amp; Full Erasure)</h2>
        <ul>
          <li><strong>Download Your Data:</strong> Export a complete JSON copy of your profile, preferences, saved searches, saved companies, applications, and viewed roles anytime from Privacy &amp; Account settings.</li>
          <li><strong>Permanent Account Deletion:</strong> Permanently delete your PostgreSQL user record, saved searches, application history, and private Cloudflare R2 resume and proof files in one step from Privacy &amp; Account settings.</li>
        </ul>
      </section>

      <section>
        <h2 style={{ fontSize: '1.2rem', fontWeight: 700, color: '#0f172a' }}>5. Security Safeguards</h2>
        <p>
          Every personal account endpoint requires verified authentication and enforces strict user-ownership isolation on every read, update, and deletion request. We never ask for personal email inbox passwords.
        </p>
      </section>

      <div style={{ marginTop: '2.5rem', paddingTop: '1rem', borderTop: '1px solid #e2e8f0', display: 'flex', gap: '1.5rem', fontSize: '0.9rem' }}>
        <Link href="/terms" style={{ color: '#0284c7', fontWeight: 600 }}>Terms of Service</Link>
        <Link href="/dashboard" style={{ color: '#0284c7', fontWeight: 600 }}>Return to Dashboard</Link>
      </div>
    </div>
  );
}
