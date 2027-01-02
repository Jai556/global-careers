import Link from 'next/link';
import Sky from '@/components/Sky/Sky';

export const metadata = { title: 'Page not found' };

export default function NotFound() {
  return (
    <Sky title="This page is not on the map" intro="The job may have closed, or the link may be wrong.">
      <Link href="/jobs" className="solid-btn">Browse open jobs</Link>
    </Sky>
  );
}
