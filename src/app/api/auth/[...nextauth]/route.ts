import { NextRequest, NextResponse } from 'next/server';
import { handlers } from '@/auth';

export async function GET(req: NextRequest) {
  // Visiting /api/auth/signin/<provider> with GET triggers Auth.js UnknownAction -> 500 Configuration error;
  // redirect gracefully to the Auth.js CSRF sign-in page instead.
  if (req.nextUrl.pathname.startsWith('/api/auth/signin/')) {
    const signInUrl = new URL('/api/auth/signin', req.url);
    const callbackUrl = req.nextUrl.searchParams.get('callbackUrl');
    if (callbackUrl && callbackUrl.startsWith('/') && !callbackUrl.startsWith('//')) {
      signInUrl.searchParams.set('callbackUrl', callbackUrl);
    }
    return NextResponse.redirect(signInUrl, 302);
  }

  return handlers.GET(req);
}

export const { POST } = handlers;
