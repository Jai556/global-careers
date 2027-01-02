import type { Metadata } from 'next';
import Link from 'next/link';
import Sky from '@/components/Sky/Sky';

export const metadata: Metadata = { title: 'Email alerts', robots: { index: false }, referrer: 'no-referrer' };

export default async function UnsubscribePage({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const { u, t, state } = await searchParams;
  if (state === 'done') {
    return (
      <Sky title="You are unsubscribed" intro={<p>We will not email you about new jobs. Your saved searches are still there.</p>}>
        <Link href="/jobs" className="solid-btn">Browse jobs</Link>
      </Sky>
    );
  }
  if (state === 'invalid' || typeof u !== 'string' || typeof t !== 'string') {
    return (
      <Sky title="This link does not work" intro={<p>Sign in and switch off the alert next to your saved search instead.</p>}>
        <Link href="/dashboard?tab=applied" className="solid-btn">Open saved searches</Link>
      </Sky>
    );
  }
  return (
    <Sky title="Stop job emails?" intro={<p>This switches off email alerts for all your saved searches.</p>}>
      <form method="post" action={`/api/alerts/unsubscribe?${new URLSearchParams({ u, t, from: 'page' })}`}>
        <button type="submit" className="solid-btn">Unsubscribe</button>
      </form>
    </Sky>
  );
}
