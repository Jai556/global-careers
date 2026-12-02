import { NextResponse } from 'next/server';
import { requireUserSession } from '@/lib/authGuard';
import { isAdminEmail } from '@/lib/security';

export const dynamic = 'force-dynamic';

/**
 * GET /api/user/session-meta
 * Returns the authenticated user's ID, email, and whether they hold admin status.
 */
export async function GET() {
  const { userId, email, errorResponse } = await requireUserSession();
  if (errorResponse) return errorResponse;

  return NextResponse.json({
    userId,
    email,
    isAdmin: isAdminEmail(email)
  });
}
