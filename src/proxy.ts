import NextAuth from 'next-auth';
import { NextResponse } from 'next/server';
import authConfig from '@/auth.config';
import {
  countryCodeToDisplayCurrency,
  CURRENCY_COOKIE_NAME,
  isValidDisplayCurrency
} from '@/lib/currency';

const { auth } = NextAuth(authConfig);

export function applySecurityHeaders(response: NextResponse): NextResponse {
  response.headers.set('X-Content-Type-Options', 'nosniff');
  response.headers.set('X-Frame-Options', 'DENY');
  response.headers.set('Referrer-Policy', 'strict-origin-when-cross-origin');
  response.headers.set('Permissions-Policy', 'camera=(), microphone=(), geolocation=()');
  return response;
}

export const proxy = auth((req) => {
  if (req.nextUrl.pathname.startsWith('/dashboard') && !req.auth) {
    const signInUrl = new URL('/api/auth/signin', req.url);
    signInUrl.searchParams.set('callbackUrl', `${req.nextUrl.pathname}${req.nextUrl.search}`);
    return applySecurityHeaders(NextResponse.redirect(signInUrl));
  }

  const cookieCurrency = req.cookies.get(CURRENCY_COOKIE_NAME)?.value;
  if (isValidDisplayCurrency(cookieCurrency)) {
    return applySecurityHeaders(NextResponse.next());
  }

  const detectedCurrency = countryCodeToDisplayCurrency(
    req.headers.get('x-vercel-ip-country') || req.headers.get('cf-ipcountry')
  );
  const requestHeaders = new Headers(req.headers);
  requestHeaders.set('x-gc-currency', detectedCurrency);

  const response = NextResponse.next({
    request: { headers: requestHeaders }
  });

  if (req.method === 'GET' && !req.nextUrl.pathname.startsWith('/api/')) {
    response.cookies.set(CURRENCY_COOKIE_NAME, detectedCurrency, {
      path: '/',
      maxAge: 2592000,
      sameSite: 'lax'
    });
  }

  return applySecurityHeaders(response);
});

export const config = {
  matcher: ['/((?!_next/static|_next/image|favicon.ico|.*\\.(?:png|jpg|jpeg|svg|webp|ico)$).*)']
};
