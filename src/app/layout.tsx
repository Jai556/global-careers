import Link from 'next/link';
import type { Metadata, Viewport } from 'next';
import { Host_Grotesk } from 'next/font/google';
import { Analytics } from '@vercel/analytics/next';
import './globals.css';
import Header from '../components/Header/Header';
import { UserActivityProvider } from '../context/UserActivityContext';
import { CurrencyProvider } from '../context/CurrencyContext';
import WaterEffect from '../components/Effects/WaterEffect';
import AuthSessionProvider from '../components/Auth/AuthSessionProvider';

const orbitFont = Host_Grotesk({ subsets: ['latin'], variable: '--font-orbit' });

const SITE_URL = (
  process.env.NEXT_PUBLIC_SITE_URL ||
  process.env.BACKEND_API_URL ||
  'https://www.globalcareers.page'
).replace(/\/$/, '');

export const metadata: Metadata = {
  metadataBase: new URL(SITE_URL),
  applicationName: 'Global Careers',
  title: {
    default: 'Global Careers | Verified Global & Startup Tech Jobs',
    template: '%s | Global Careers',
  },
  description:
    'For software engineers, graduates, and interns worldwide comparing verified remote, visa-friendly, and startup jobs with source-checked location eligibility, multi-currency pay conversions, saved searches, and opt-in alerts.',
  openGraph: {
    type: 'website',
    siteName: 'Global Careers',
    title: 'Global Careers | Verified Global & Startup Tech Jobs',
    description:
      'For software engineers, graduates, and interns comparing global & remote startup jobs with verified location eligibility, multi-currency pay conversions, and direct source links.',
    url: SITE_URL,
  },
  twitter: {
    card: 'summary_large_image',
    title: 'Global Careers | Verified Global & Startup Tech Jobs',
    description:
      'Verified global & startup tech jobs with source-checked location eligibility, multi-currency pay conversions, saved searches, and opt-in alerts.',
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
    <html lang="en" className={orbitFont.variable}>
      <body>
        <script
          type="application/ld+json"
          dangerouslySetInnerHTML={{ __html: JSON.stringify(structuredData) }}
        />
        <AuthSessionProvider>
          <CurrencyProvider>
            <UserActivityProvider>
              <WaterEffect />
              <Header />
              <main>
                {children}
              </main>
              <footer className="site-footer">
                <span>Global Careers</span>
                <Link href="/contact">Contact &amp; Report Bug</Link>
                <a href="mailto:praveen13112004@gmail.com">praveen13112004@gmail.com</a>
                <Link href="/privacy">Privacy Policy</Link>
                <Link href="/terms">Terms of Service</Link>
              </footer>
            </UserActivityProvider>
          </CurrencyProvider>
        </AuthSessionProvider>
        <Analytics />
      </body>
    </html>
  );
}
