import { NextRequest, NextResponse } from 'next/server';
import { auth } from '@/auth';
import { prisma } from '@/lib/prisma';
import { authenticateRunnerRequest } from '@/lib/runnerAuth';

/**
 * Verifies the active Google OAuth NextAuth session and returns the owning DB user.
 * Fails closed with 401 if no verified session exists.
 */
export async function requireSessionUser() {
  const session = await auth();
  const email = session?.user?.email?.toLowerCase().trim();

  if (!email) {
    return {
      user: null,
      errorResponse: NextResponse.json(
        { error: 'Authentication required. Please sign in with Google.' },
        { status: 401 }
      )
    };
  }

  const user = await prisma.user.findUnique({
    where: { email }
  });

  if (!user) {
    return {
      user: null,
      errorResponse: NextResponse.json(
        { error: 'User account not found. Please sign in again.' },
        { status: 401 }
      )
    };
  }

  return { user, errorResponse: null };
}

export async function authenticateRunnerToken(req: NextRequest) {
  return await authenticateRunnerRequest(req);
}

/**
 * Strips private server-only credential fields before returning user objects to API clients.
 */
export function sanitizeUserForClient(user: any) {
  if (!user) return null;
  const { runnerApiKeyHash, fingerprintHash, ...safeUser } = user;
  return {
    ...safeUser,
    hasRunnerToken: Boolean(runnerApiKeyHash),
    hasFingerprint: Boolean(fingerprintHash)
  };
}
