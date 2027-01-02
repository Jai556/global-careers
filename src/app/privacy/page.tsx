import Link from 'next/link';
import LegalPage from '@/components/Legal/LegalPage';

export const metadata = {
  title: 'Privacy Policy',
  description: 'Data protection, resume storage, AI processing, retention, deletion, DPDP Act 2023 & EU GDPR privacy disclosures for Global Careers.'
};

export default function PrivacyPolicyPage() {
  return (
    <LegalPage
      title="Privacy policy"
      updated={<>Effective Date: January 2027 • Policy Version: 2027-01-v1 • Aligned with India DPDP Act 2023 / Rules 2025 &amp; EU GDPR</>}
      other={<Link href="/terms">Terms of service</Link>}
    >
      <section>
        <h2>1. Personal Data We Collect</h2>
        <ul>
          <li><strong>Account Identity:</strong> Email address, display name, and profile avatar provided by Google sign-in.</li>
          <li><strong>Candidate Profile &amp; Resume Data:</strong> Optional phone number, GitHub/LinkedIn/portfolio URLs, preferred application email, job role &amp; location preferences, saved companies, saved searches, uploaded PDF resume (up to 4.4 MB), and extracted plaintext (up to 20,000 characters).</li>
          <li><strong>Activity &amp; Application History:</strong> Recently viewed roles and jobs you bookmark (&quot;Save Job&quot;) or mark as applied.</li>
          <li><strong>Security Metadata:</strong> Privacy-preserving anti-abuse verification hashes used to protect platform fairness and account security.</li>
        </ul>
      </section>

      <section>
        <h2>2. Resume Storage, AI Processing &amp; Retention</h2>
        <ul>
          <li><strong>Private Resume File Storage:</strong> Uploaded PDF resumes are saved in private Cloudflare R2 object storage under your account key (<code>resumes/&lt;userId&gt;/</code>), while extracted plaintext, skills, and links (<code>pdf-parse</code> / <code>pdf-lib</code>) are stored in our PostgreSQL database. Uploading a PDF does not call external LLMs.</li>
          <li><strong>AI Processing (On Request / Consent):</strong> When you explicitly request role fit recommendations or ask the AI Career Assistant questions about a posting, up to 6,000 characters of your extracted resume text and relevant job details are processed by our configured AI provider (Google Gemini or Hugging Face fallback, or deterministic local matching if AI providers are unavailable).</li>
          <li><strong>Anonymous Aggregate Funnel Counts &amp; Web Analytics:</strong> To measure search quality without user profiling, we record aggregate daily UTC counts of funnel steps (<code>search</code>, <code>detail</code>, <code>apply</code>, <code>save</code>, <code>return</code>) without cookies, IP addresses, user IDs, or personal search terms (honoring <code>DNT</code> and <code>GPC</code>), alongside cookieless Vercel Web Analytics for aggregate pageview and referral traffic counts.</li>
          <li><strong>Functional Display Currency Preference:</strong> To show estimated salary conversions in your region’s currency (detected from CDN country headers or your chosen switcher setting), an optional non-tracking cookie (<code>gc_currency</code>) stores only your currency code (e.g. <code>USD</code>, <code>INR</code>, <code>SGD</code>).</li>
          <li><strong>Country Preference:</strong> To show which jobs are open to people where you live, we read the country from your connection on each visit. If you choose another country, a non-tracking cookie (<code>gc_country</code>) stores only that country code for a year.</li>
          <li><strong>Retention Schedule:</strong> Resume PDFs, parsed text, saved searches, and tracked applications remain until you replace your resume, remove saved items, or delete your account.</li>
        </ul>
      </section>

      <section>
        <h2>3. Opt-In Alerts &amp; Consent Controls</h2>
        <p>
          Job notifications and saved-search alerts are strictly opt-in and stay disabled by default (<code>alertsEnabled = false</code>) until you explicitly enable them in your preferences or saved searches. If you turn on email alerts, we send your Google account email address and the matching job listings to our email provider, Resend, to deliver at most one email a day. Every email has a one-click unsubscribe link. You also manage AI Assistant and automation consent inside <Link href="/dashboard?tab=privacy">Account &amp; Data settings</Link> and can withdraw consent at any time.
        </p>
      </section>

      <section>
        <h2>4. Your Rights (Access, Portability &amp; Full Erasure)</h2>
        <ul>
          <li><strong>Download Your Data:</strong> Export a complete JSON copy of your profile, preferences, saved searches, saved companies, applications, and viewed roles anytime from Account &amp; Data settings.</li>
          <li><strong>Permanent Account Deletion:</strong> Permanently delete your PostgreSQL user record, saved searches, application history, and private Cloudflare R2 resume and proof files in one step from Account &amp; Data settings.</li>
        </ul>
      </section>

      <section>
        <h2>5. Security Safeguards</h2>
        <p>
          Every personal account endpoint requires verified authentication and enforces strict user-ownership isolation on every read, update, and deletion request. We never ask for personal email inbox passwords.
        </p>
      </section>
    </LegalPage>
  );
}
