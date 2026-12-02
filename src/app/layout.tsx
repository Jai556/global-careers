import Link from 'next/link';
import type { Metadata, Viewport } from 'next';
import './globals.css';
import Header from '../components/Header/Header';
import { UserActivityProvider } from '../context/UserActivityContext';
import WaterEffect from '../components/Effects/WaterEffect';
import AuthSessionProvider from '../components/Auth/AuthSessionProvider';

export const metadata: Metadata = {
  title: 'Global Careers | Find High-Paying Jobs Worldwide',
  description: 'A global job-search platform that collects permitted job listings from company career pages, ATS systems, and job boards.',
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
  return (
    <html lang="en">
      <body>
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
      </body>
    </html>
  );
}
