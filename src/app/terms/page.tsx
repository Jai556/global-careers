import Link from 'next/link';
import LegalPage from '@/components/Legal/LegalPage';

export const metadata = {
  title: 'Terms of Service',
  description: 'Terms of Service, candidate responsibilities, and third-party job portal terms.'
};

export default function TermsOfServicePage() {
  return (
    <LegalPage
      title="Terms of service"
      updated={<>Effective Date: December 2026 • Policy Version: 2026-12-v1</>}
      other={<Link href="/privacy">Privacy policy</Link>}
    >
      <section>
        <h2>1. Acceptance &amp; Purpose</h2>
        <p>
          Global Careers provides public job discovery, career insights, resume parsing, and private application tracking. By creating an account, you agree to these Terms of Service and our <Link href="/privacy">Privacy Policy</Link>.
        </p>
      </section>

      <section>
        <h2>2. Candidate Truthfulness</h2>
        <p>
          You are solely responsible for verifying the accuracy and completeness of all profile details, resumes, work eligibility responses, and materials submitted to employers.
        </p>
      </section>

      <section>
        <h2>3. Third-Party Job Portals</h2>
        <p>
          Job listings link directly to employer websites and external application portals. Each application you submit on an external employer website is governed by that employer&apos;s own terms and privacy practices.
        </p>
      </section>

      <section>
        <h2>4. Disclaimers &amp; Account Termination</h2>
        <p>
          The service is provided &ldquo;as is&rdquo; without guarantees of interview outcomes or continuous uptime. You may export your data or permanently delete your account at any time from your Dashboard Account &amp; Data settings.
        </p>
      </section>
    </LegalPage>
  );
}
