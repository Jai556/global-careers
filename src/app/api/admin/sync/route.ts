import { NextRequest, NextResponse } from 'next/server';
import { requireAdminSession } from '@/lib/authGuard';
import { filterAdaptersBySource, runJobIngestion, SYNC_TIME_BUDGET_MS } from '@/lib/ingestion/syncJobs';

export const dynamic = 'force-dynamic';
export const maxDuration = 300;

export async function POST(request: NextRequest) {
  const { errorResponse } = await requireAdminSession();
  if (errorResponse) return errorResponse;

  const sourceParam = request.nextUrl.searchParams.get('source');
  if (sourceParam && !filterAdaptersBySource(sourceParam).valid) {
    return NextResponse.json(
      { error: `Invalid source parameter "${sourceParam}". Valid options: greenhouse, lever, ashby, adzuna, arbeitnow, remotive.` },
      { status: 400 }
    );
  }

  try {
    const summary = await runJobIngestion({ sourceFilter: sourceParam, timeBudgetMs: SYNC_TIME_BUDGET_MS });
    return NextResponse.json(summary, { status: 200 });
  } catch (error) {
    return NextResponse.json(
      { error: error instanceof Error ? error.message : 'Admin sync failed' },
      { status: 500 }
    );
  }
}
