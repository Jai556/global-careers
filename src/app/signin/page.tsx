import type { Metadata } from 'next';
import Link from 'next/link';
import { redirect } from 'next/navigation';
import { Bookmark, ClipboardList, Search } from 'lucide-react';
import { auth } from '@/auth';
import SignInActions, { BackButton } from '@/components/Auth/SignInActions';
import Sky from '@/components/Sky/Sky';
import { safeReturnPath } from '@/lib/auth/startSignIn';
import { SITE_URL } from '@/lib/siteUrl';
import styles from './signin.module.css';

export const metadata: Metadata = {
  title: 'Sign in',
  description: 'Sign in to save jobs, save searches and track your applications.',
  robots: { index: false }
};

const ERRORS: Record<string, string> = {
  AccessDenied: 'Google did not confirm your email address, so we could not sign you in. Try another Google account.',
  OAuthAccountNotLinked: 'That email already uses a different way to sign in.',
  Configuration: 'Sign-in is not working right now. Please try again in a few minutes.'
};

const BENEFITS = [
  { icon: Bookmark, title: 'Save jobs', text: 'Keep the ones you like and come back later.' },
  { icon: Search, title: 'Save searches', text: 'Run the same search again in one tap.' },
  { icon: ClipboardList, title: 'Track applications', text: 'See where you applied and what happened next.' }
];

export default async function SignInPage({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const query = await searchParams;
  const requested = typeof query.callbackUrl === 'string' ? query.callbackUrl : '';
  const returnTo = safeReturnPath(requested.startsWith(SITE_URL) ? requested.slice(SITE_URL.length) || '/' : requested);
  const error = typeof query.error === 'string' ? (ERRORS[query.error] ?? 'We could not sign you in. Please try again.') : null;
  const session = await auth().catch(() => null);
  if (session?.user) redirect(returnTo);

  return (
    <Sky above={<BackButton />} title="Sign in" intro={<p>Browsing and applying are free without an account. Sign in to keep track of it all.</p>}>
      <div className={styles.card}>
        <ul className={styles.benefits}>
          {BENEFITS.map(({ icon: Icon, title, text }) => (
            <li key={title}>
              <Icon size={20} aria-hidden="true" />
              <span><strong>{title}</strong>{text}</span>
            </li>
          ))}
        </ul>
        {error && <p role="alert" className={styles.error}>{error}</p>}
        <SignInActions returnTo={returnTo} />
        <p className={styles.terms}>
          By signing in you agree to our <Link href="/terms">Terms of Service</Link> and <Link href="/privacy">Privacy Policy</Link>,
          and let our AI assistant read your resume when you ask it for job matches. You can turn that off in Account &amp; data.
        </p>
      </div>
    </Sky>
  );
}
