import { NextRequest, NextResponse } from 'next/server';
import { requireAdminSession } from '@/lib/authGuard';
import { filterAdaptersBySource, runJobIngestion } from '@/lib/ingestion/syncJobs';

export const dynamic = 'force-dynamic';
export const maxDuration = 300;

export async function POST(request?: NextRequest) {
  const { errorResponse } = await requireAdminSession();
  if (errorResponse) return errorResponse;

  const sourceParam = request ? new URL(request.url).searchParams.get('source') : null;
  if (sourceParam && !filterAdaptersBySource(sourceParam).valid) {
    return NextResponse.json(
      { error: `Invalid source parameter "${sourceParam}". Valid options: greenhouse, lever, adzuna, arbeitnow, remotive.` },
      { status: 400 }
    );
  }

  try {
    const summary = await runJobIngestion({ sourceFilter: sourceParam });
    return NextResponse.json(summary, { status: 200 });
  } catch (error: any) {
    return NextResponse.json(
      { error: error.message || 'Admin sync failed' },
      { status: 500 }
    );
  }
}
