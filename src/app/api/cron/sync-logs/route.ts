import { NextResponse } from 'next/server';
import { prisma } from '../../../../lib/prisma';
import { requireAdminSession } from '../../../../lib/authGuard';

export const dynamic = 'force-dynamic';

export async function GET(request: Request) {
  try {
    const { errorResponse } = await requireAdminSession();
    if (errorResponse) return errorResponse;

    if (new URL(request.url).searchParams.has('health')) {
      const [sources, boards] = await Promise.all([
        prisma.jobSource.findMany({
          orderBy: { name: 'asc' },
          select: { name: true, enabled: true, lastAttemptAt: true, lastSyncedAt: true }
        }),
        prisma.watchedBoard.findMany({
          where: { enabled: true },
          orderBy: [{ consecutiveFailures: 'desc' }, { lastSuccessfulPollAt: { sort: 'asc', nulls: 'first' } }],
          select: { companyName: true, lastPolledAt: true, lastSuccessfulPollAt: true, consecutiveFailures: true }
        })
      ]);
      return NextResponse.json({ sources, boards });
    }

    const logs = await prisma.syncRun.findMany({
      orderBy: { startedAt: 'desc' },
      take: 20
    });
    return NextResponse.json(logs);
  } catch (error) {
    console.error('Error fetching sync logs:', error);
    return NextResponse.json({ error: 'Internal Server Error' }, { status: 500 });
  }
}
