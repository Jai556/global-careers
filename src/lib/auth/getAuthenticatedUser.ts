import { NextRequest } from 'next/server';
import { requireUserSession } from '@/lib/authGuard';
import { authenticateRunnerRequest } from '@/lib/runnerAuth';
import type { User } from '@prisma/client';

export async function requireSessionUser() {
  const res = await requireUserSession();
  return { user: res.user, errorResponse: res.errorResponse };
}

export async function authenticateRunnerToken(req: NextRequest) {
  return await authenticateRunnerRequest(req);
}

/**
 * Strips private server-only credential fields before returning user objects to API clients.
 */
export function sanitizeUserForClient<T extends User>(user: T | null) {
  if (!user) return null;
  const { runnerApiKeyHash, fingerprintHash, ...safeUser } = user;
  return {
    ...safeUser,
    emailVerified: Boolean(user.emailVerified),
    hasRunnerToken: Boolean(runnerApiKeyHash),
    hasFingerprint: Boolean(fingerprintHash)
  };
}
