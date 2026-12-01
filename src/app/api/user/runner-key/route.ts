import { NextResponse } from 'next/server';
import { prisma } from '@/lib/prisma';
import { requireSessionUser } from '@/lib/auth/getAuthenticatedUser';
import { generateRunnerApiKey } from '@/lib/runnerAuth';

/**
 * POST /api/user/runner-key
 * Generates or rotates the authenticated user's RUNNER_API_KEY, stores only its SHA-256
 * hash in PostgreSQL, and returns the plaintext key once for pasting into runner .env.
 */
export async function POST() {
  try {
    const { user: sessionUser, errorResponse } = await requireSessionUser();
    if (errorResponse || !sessionUser) return errorResponse!;

    const { plaintextKey, keyHash } = generateRunnerApiKey();

    await prisma.user.update({
      where: { id: sessionUser.id },
      data: { runnerApiKeyHash: keyHash }
    });

    return NextResponse.json({
      success: true,
      key: plaintextKey,
      message: 'Paste RUNNER_API_KEY into auto-applier-ai/.env. Keep this key private.'
    });
  } catch (error: any) {
    return NextResponse.json({ error: error.message }, { status: 500 });
  }
}
