'use client';

import { useState, useSyncExternalStore } from 'react';
import { useRouter } from 'next/navigation';
import { signIn } from 'next-auth/react';
import { ArrowLeft } from 'lucide-react';
import { isInAppBrowser } from '@/lib/auth/startSignIn';
import styles from './SignInActions.module.css';

const noChanges = () => () => {};

export function BackButton() {
  const router = useRouter();
  return (
    <button
      type="button"
      className={styles.back}
      onClick={() => {
        // Opened from a link in another app there is nothing to go back to.
        if (window.history.length > 1) router.back();
        else router.push('/');
      }}
    >
      <ArrowLeft size={17} aria-hidden="true" /> Back
    </button>
  );
}

export default function SignInActions({ returnTo }: { returnTo: string }) {
  const inApp = useSyncExternalStore(noChanges, () => isInAppBrowser(navigator.userAgent), () => false);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<string | null>(null);

  const start = async () => {
    setBusy(true);
    setMessage(null);
    try {
      await signIn('google', { callbackUrl: returnTo });
    } catch {
      setMessage('Could not reach Google. Check your connection and try again.');
      setBusy(false);
    }
  };

  const copy = async () => {
    try {
      await navigator.clipboard.writeText(window.location.href);
      setMessage('Link copied. Paste it in Chrome or Safari.');
    } catch {
      setMessage(`Open this address in Chrome or Safari: ${window.location.host}/signin`);
    }
  };

  return (
    <div className={styles.actions}>
      {inApp && (
        <div className={styles.inApp}>
          <p>
            <strong>Open this page in Chrome or Safari first.</strong> Google does not allow sign-in inside this app. Tap the menu (⋯) at the top, then “Open in browser”.
          </p>
          <button type="button" className={styles.copy} onClick={copy}>Copy link</button>
        </div>
      )}
      <button type="button" className={`solid-btn ${styles.google}`} onClick={start} disabled={busy}>
        <svg width="20" height="20" viewBox="0 0 48 48" aria-hidden="true">
          <path fill="#EA4335" d="M24 9.5c3.5 0 6.6 1.2 9.1 3.6l6.8-6.8C35.8 2.4 30.3 0 24 0 14.6 0 6.5 5.4 2.6 13.2l7.9 6.2C12.4 13.7 17.7 9.5 24 9.5z" />
          <path fill="#4285F4" d="M47 24.5c0-1.6-.1-3.1-.4-4.5H24v9h12.9c-.6 3-2.3 5.500-4.800 7.200l7.700 6C44.400 38 47 31.800 47 24.500z" />
          <path fill="#FBBC05" d="M10.500 28.600A14.500 14.500 0 0 1 10.500 19.400l-7.900-6.200a24 24 0 0 0 0 21.600z" />
          <path fill="#34A853" d="M24 48c6.500 0 11.900-2.100 15.900-5.800l-7.700-6c-2.100 1.400-4.900 2.300-8.200 2.300-6.300 0-11.600-4.200-13.500-9.900l-7.900 6.200C6.500 42.600 14.600 48 24 48z" />
        </svg>
        {busy ? 'Opening Google…' : 'Continue with Google'}
      </button>
      {message && <p role="status" className={styles.message}>{message}</p>}
    </div>
  );
}
