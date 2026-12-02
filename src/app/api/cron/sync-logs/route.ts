import { NextResponse } from 'next/server';
import { prisma } from '../../../../lib/prisma';
import { requireAdminSession } from '../../../../lib/authGuard';

export const dynamic = 'force-dynamic';

export async function GET() {
  try {
    const { errorResponse } = await requireAdminSession();
    if (errorResponse) return errorResponse;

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
