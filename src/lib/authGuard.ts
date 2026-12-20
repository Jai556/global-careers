import { NextRequest, NextResponse } from 'next/server';
import { auth } from '@/auth';
import { prisma } from '@/lib/prisma';
import { authenticateRunnerRequest } from '@/lib/runnerAuth';
import { isAdminEmail } from '@/lib/security';
import type { User } from '@prisma/client';

export interface AuthGuardFailure {
  userId: '';
  email: '';
  user: null;
  authType: null;
  errorResponse: NextResponse;
}

export interface AuthGuardSuccess {
  userId: string;
  email: string;
  user: User;
  authType: 'session' | 'runner';
  errorResponse: null;
}

export type AuthGuardResult = AuthGuardSuccess | AuthGuardFailure;

function unauthorized(message = 'Authentication required. Please sign in with Google.'): AuthGuardFailure {
  return {
    userId: '',
    email: '',
    user: null,
    authType: null,
    errorResponse: NextResponse.json({ error: message }, { status: 401 })
  };
}

/**
 * Verifies the active NextAuth session and resolves the owning User record in PostgreSQL.
 * Fails closed with 401 if unauthenticated or user record no longer exists.
 */
export async function requireUserSession(): Promise<AuthGuardResult> {
  const session = await auth();
  const sessionId = session?.user?.id;
  const sessionEmail = session?.user?.email?.toLowerCase().trim();

  if (!sessionId && !sessionEmail) {
    return unauthorized();
  }

  const user = sessionId
    ? await prisma.user.findUnique({ where: { id: sessionId } })
    : await prisma.user.findUnique({ where: { email: sessionEmail! } });

  if (!user) {
    return unauthorized('User account not found. Please sign in again.');
  }

  return {
    userId: user.id,
    email: user.email,
    user,
    authType: 'session',
    errorResponse: null
  };
}

/**
 * Authenticates via Bearer RUNNER_API_KEY first, or falls back to browser NextAuth session.
 * Rejects immediately with 401 if a malformed/invalid Bearer token is presented.
 */
export async function requireUserOrRunner(request: NextRequest): Promise<AuthGuardResult> {
  const authHeader = request.headers.get('authorization');
  if (authHeader && authHeader.toLowerCase().startsWith('bearer ')) {
    const runnerUser = await authenticateRunnerRequest(request);
    if (!runnerUser) {
      return unauthorized('Invalid or revoked runner API key.');
    }
    return {
      userId: runnerUser.id,
      email: runnerUser.email,
      user: runnerUser,
      authType: 'runner',
      errorResponse: null
    };
  }

  return await requireUserSession();
}

/**
 * Requires an authenticated session whose email is listed in ADMIN_EMAILS.
 */
export async function requireAdminSession(): Promise<AuthGuardResult> {
  const sessionAuth = await requireUserSession();
  if (sessionAuth.errorResponse) {
    return sessionAuth;
  }

  if (!isAdminEmail(sessionAuth.email)) {
    return {
      userId: '',
      email: '',
      user: null,
      authType: null,
      errorResponse: NextResponse.json(
        { error: 'Forbidden: admin privileges required.' },
        { status: 403 }
      )
    };
  }

  return sessionAuth;
}
