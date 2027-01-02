import { NextResponse } from 'next/server';
import { prisma } from '@/lib/prisma';
import { requireAdminSession } from '@/lib/authGuard';
import { generateRunnerApiKey } from '@/lib/runnerAuth';
import { checkRateLimit, createRateLimitHeaders } from '@/lib/rateLimit';
import { getErrorMessage } from '@/lib/errorMessage';

/**
 * POST /api/user/runner-key
 * Admins only, like the page that offers it. Requires ToS + automation consent before generating/rotating RUNNER_API_KEY.
 * Enforces max 5 rotations per hour per user.
 */
export async function POST() {
  try {
    const { userId, user: sessionUser, errorResponse } = await requireAdminSession();
    if (errorResponse || !sessionUser) return errorResponse!;

    if (!sessionUser.tosAcceptedAt || !sessionUser.automationConsentGivenAt) {
      return NextResponse.json(
        {
          error:
            'Please accept the Terms of Service and grant Autonomous Runner & R2 Proof Storage consent in Privacy Controls before generating a runner key.'
        },
        { status: 403 }
      );
    }

    const rate = await checkRateLimit({
      key: `runner-key:user:${userId}`,
      limit: 5,
      windowMs: 60 * 60 * 1000
    });
    if (!rate.allowed) {
      return NextResponse.json(
        { error: 'Runner key rotation rate limit reached (max 5/hour). Try again later.' },
        { status: 429, headers: createRateLimitHeaders(rate) }
      );
    }

    const { plaintextKey, keyHash } = generateRunnerApiKey();

    await prisma.user.update({
      where: { id: userId },
      data: { runnerApiKeyHash: keyHash }
    });

    return NextResponse.json(
      {
        success: true,
        key: plaintextKey,
        message: 'Paste RUNNER_API_KEY into auto-applier-ai/.env. Keep this key private.'
      },
      { headers: createRateLimitHeaders(rate) }
    );
  } catch (error) {
    return NextResponse.json({ error: getErrorMessage(error) || 'Internal Server Error' }, { status: 500 });
  }
}
