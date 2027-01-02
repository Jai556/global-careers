import { signIn } from 'next-auth/react';

/** Google refuses to sign people in inside these apps' own browsers, so they must open the site in a normal one. */
export const isInAppBrowser = (userAgent: string) => /\b(?:Instagram|FBAN|FBAV|FB_IAB|Line\/|MicroMessenger|Snapchat|BytedanceWebview|musical_ly|LinkedInApp)/i.test(userAgent);

/** Only paths on this site, so a link can never send people elsewhere after they sign in. */
export function safeReturnPath(value: unknown, fallback = '/dashboard'): string {
  if (typeof value !== 'string' || !value) return fallback;
  try {
    const base = 'https://site.invalid';
    const url = new URL(value, base);
    const sameSite = url.origin === base || (typeof window !== 'undefined' && url.origin === window.location.origin);
    const path = `${url.pathname}${url.search}${url.hash}`;
    return sameSite && !path.startsWith('//') && url.pathname !== '/signin' ? path : fallback;
  } catch {
    return fallback;
  }
}

/** Goes straight to Google, except where Google would refuse and our page has to explain. */
export function startSignIn() {
  if (isInAppBrowser(navigator.userAgent)) openSignInPage();
  else void signIn('google');
}

/** For buttons that did not say "Sign in", such as Save job: our page explains why an account is needed. */
export function openSignInPage() {
  const here = window.location.pathname + window.location.search;
  // A full page load keeps this usable from any button, with no router to pass in.
  // eslint-disable-next-line @next/next/no-location-assign-relative-destination
  window.location.href = `/signin?callbackUrl=${encodeURIComponent(here)}`;
}
