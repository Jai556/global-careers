'use client';

import { useEffect } from 'react';
import Sky from '@/components/Sky/Sky';

export default function ErrorPage({ error, retry }: { error: Error & { digest?: string }; retry: () => void }) {
  useEffect(() => {
    console.error(error);
  }, [error]);

  return (
    <Sky title="This page could not load" intro="Our job data did not respond. Your saved jobs and account are not affected.">
      <button type="button" className="solid-btn" onClick={() => retry()}>Try again</button>
    </Sky>
  );
}
