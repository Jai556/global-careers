import type { Metadata } from 'next';
import DashboardClient from './DashboardClient';

export const metadata: Metadata = {
  title: 'Dashboard',
  description: 'Your resume, job preferences, saved companies and applications.',
  robots: { index: false }
};

export default function DashboardPage() {
  return <DashboardClient />;
}
