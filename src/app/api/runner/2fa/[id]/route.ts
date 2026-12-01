import { NextRequest, NextResponse } from 'next/server';
import { prisma } from '@/lib/prisma';
import { authenticateRunnerRequest } from '@/lib/runnerAuth';

/**
 * GET /api/runner/2fa/[id]
 * Polled by the user's authenticated runner. Scoped strictly to runnerUser.id.
 * Atomically transitions ANSWERED -> CONSUMED upon delivering the code so it cannot be replayed.
 */
export async function GET(
  req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const runnerUser = await authenticateRunnerRequest(req);
    if (!runnerUser) {
      return NextResponse.json({ error: 'Unauthorized runner key' }, { status: 401 });
    }

    const { id } = await context.params;

    const challenge = await prisma.twoFactorChallenge.findFirst({
      where: { id, userId: runnerUser.id }
    });

    if (!challenge) {
      return NextResponse.json({ error: '2FA challenge not found' }, { status: 404 });
    }

    const now = new Date();
    if (challenge.expiresAt < now && (challenge.status === 'PENDING' || challenge.status === 'ANSWERED')) {
      await prisma.twoFactorChallenge.updateMany({
        where: { id: challenge.id, userId: runnerUser.id, status: { in: ['PENDING', 'ANSWERED'] } },
        data: { status: 'EXPIRED' }
      });
      return NextResponse.json({ status: 'EXPIRED', code: null });
    }

    if (challenge.status === 'ANSWERED' && challenge.code) {
      // Atomically claim the code so duplicate polls/runners cannot replay it
      const claimed = await prisma.twoFactorChallenge.updateMany({
        where: {
          id: challenge.id,
          userId: runnerUser.id,
          status: 'ANSWERED'
        },
        data: { status: 'CONSUMED' }
      });

      if (claimed.count === 1) {
        return NextResponse.json({
          status: 'ANSWERED',
          code: challenge.code
        });
      }

      return NextResponse.json({ status: 'CONSUMED', code: null });
    }

    return NextResponse.json({
      status: challenge.status,
      code: null
    });
  } catch (error: any) {
    return NextResponse.json({ error: error.message }, { status: 500 });
  }
}

/**
 * POST /api/runner/2fa/[id]
 * Explicit acknowledgement endpoint to ensure consumed status.
 */
export async function POST(
  req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const runnerUser = await authenticateRunnerRequest(req);
    if (!runnerUser) {
      return NextResponse.json({ error: 'Unauthorized runner key' }, { status: 401 });
    }

    const { id } = await context.params;
    const updated = await prisma.twoFactorChallenge.updateMany({
      where: { id, userId: runnerUser.id, status: 'ANSWERED' },
      data: { status: 'CONSUMED' }
    });

    return NextResponse.json({ acknowledged: updated.count === 1 });
  } catch (error: any) {
    return NextResponse.json({ error: error.message }, { status: 500 });
  }
}
