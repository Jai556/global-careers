import Link from 'next/link';
import type { Metadata, Viewport } from 'next';
import { Host_Grotesk } from 'next/font/google';
import { Analytics } from '@vercel/analytics/next';
import './globals.css';
import Header from '../components/Header/Header';
import { UserActivityProvider } from '../context/UserActivityContext';
import { CurrencyProvider } from '../context/CurrencyContext';
import { SITE_URL } from '@/lib/siteUrl';
import WaterEffect from '../components/Effects/WaterEffect';
import AuthSessionProvider from '../components/Auth/AuthSessionProvider';

const orbitFont = Host_Grotesk({ subsets: ['latin'], variable: '--font-orbit' });

export const metadata: Metadata = {
  metadataBase: new URL(SITE_URL),
  applicationName: 'Global Careers',
  title: {
    default: 'Global Careers | Global & Startup Tech Jobs',
    template: '%s | Global Careers',
  },
  description:
    'Tech and startup jobs around the world for software engineers, graduates and interns. See the original listing, the date it was last seen, and pay in your currency when the employer shares it.',
  openGraph: {
    type: 'website',
    siteName: 'Global Careers',
    title: 'Global Careers | Global & Startup Tech Jobs',
    description:
      'Tech and startup jobs around the world, with a link to the original listing and pay in your currency when the employer shares it.',
    url: SITE_URL,
  },
  twitter: {
    card: 'summary_large_image',
    title: 'Global Careers | Global & Startup Tech Jobs',
    description:
      'Tech and startup jobs around the world, with a link to the original listing and pay in your currency when the employer shares it.',
  },
};

export const viewport: Viewport = {
  width: 'device-width',
  initialScale: 1,
  themeColor: '#050a1a',
  colorScheme: 'dark',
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
