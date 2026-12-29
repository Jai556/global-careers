import Link from 'next/link';
import type { Metadata, Viewport } from 'next';
import { Analytics } from '@vercel/analytics/next';
import './globals.css';
import Header from '../components/Header/Header';
import { UserActivityProvider } from '../context/UserActivityContext';
import WaterEffect from '../components/Effects/WaterEffect';
import AuthSessionProvider from '../components/Auth/AuthSessionProvider';

const SITE_URL = (
  process.env.NEXT_PUBLIC_SITE_URL ||
  process.env.BACKEND_API_URL ||
  'https://www.globalcareers.page'
).replace(/\/$/, '');

export const metadata: Metadata = {
  metadataBase: new URL(SITE_URL),
  applicationName: 'Global Careers',
  title: {
    default: 'Global Careers | Verified Global & Startup Tech Jobs in INR',
    template: '%s | Global Careers',
  },
  description:
    'For software engineers, graduates, and interns comparing global & remote startup jobs with verified location eligibility, INR pay conversions, saved searches, and opt-in alerts.',
  openGraph: {
    type: 'website',
    siteName: 'Global Careers',
    title: 'Global Careers | Verified Global & Startup Tech Jobs in INR',
    description:
      'For software engineers, graduates, and interns comparing global & remote startup jobs with verified location eligibility, INR pay conversions, and direct source links.',
    url: SITE_URL,
  },
  twitter: {
    card: 'summary_large_image',
    title: 'Global Careers | Verified Global & Startup Tech Jobs in INR',
    description:
      'Verified global & startup tech jobs with source-checked location eligibility, INR pay conversion, saved searches, and opt-in alerts.',
  },
};

export const viewport: Viewport = {
  width: 'device-width',
  initialScale: 1,
};

export default function RootLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  const structuredData = {
    '@context': 'https://schema.org',
    '@graph': [
      {
        '@type': 'WebSite',
        name: 'Global Careers',
        alternateName: 'GlobalCareers',
        url: SITE_URL,
      },
      {
        '@type': 'Organization',
        name: 'Global Careers',
        url: SITE_URL,
        logo: `${SITE_URL}/logo-192.png`,
      },
    ],
  };

  return (
    <html lang="en">
      <body>
        <script
          type="application/ld+json"
          dangerouslySetInnerHTML={{ __html: JSON.stringify(structuredData) }}
        />
        <AuthSessionProvider>
          <UserActivityProvider>
            <WaterEffect />
            <Header />
            <main>
              {children}
            </main>
            <footer style={{
              borderTop: '1px solid #e2e8f0',
              padding: '1.25rem 1.5rem',
              marginTop: '3rem',
              textAlign: 'center',
              fontSize: '0.84rem',
              color: '#64748b',
              display: 'flex',
              justifyContent: 'center',
              gap: '1.5rem',
              flexWrap: 'wrap'
            }}>
              <span>Global Careers</span>
              <Link href="/contact" style={{ color: '#0284c7', textDecoration: 'none', fontWeight: 500 }}>Contact &amp; Report Bug</Link>
              <a href="mailto:praveen13112004@gmail.com" style={{ color: '#0284c7', textDecoration: 'none', fontWeight: 500 }}>praveen13112004@gmail.com</a>
              <Link href="/privacy" style={{ color: '#0284c7', textDecoration: 'none', fontWeight: 500 }}>Privacy Policy</Link>
              <Link href="/terms" style={{ color: '#0284c7', textDecoration: 'none', fontWeight: 500 }}>Terms of Service</Link>
            </footer>
          </UserActivityProvider>
        </AuthSessionProvider>
        <Analytics />
      </body>
    </html>
  );
}
