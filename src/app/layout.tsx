import type { Metadata } from 'next';
import './globals.css';
import Header from '../components/Header/Header';
import { UserActivityProvider } from '../context/UserActivityContext';
import WaterEffect from '../components/Effects/WaterEffect';

export const metadata: Metadata = {
  title: 'Global Careers | Find High-Paying Jobs Worldwide',
  description: 'A global job-search platform that collects permitted job listings from company career pages, ATS systems, and job boards.',
};

export default function RootLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <html lang="en">
      <body>
        <UserActivityProvider>
          <WaterEffect />
          <Header />
          <main>
            {children}
          </main>
        </UserActivityProvider>
      </body>
    </html>
  );
}
