import { NextRequest, NextResponse } from 'next/server';
import { timingSafeSecretEqual } from '@/lib/security';
import { filterAdaptersBySource, runJobIngestion } from '@/lib/ingestion/syncJobs';

export const dynamic = 'force-dynamic';
export const maxDuration = 300;

export async function GET(request: NextRequest) {
  const expectedSecret = process.env.CRON_SECRET;
  if (!expectedSecret) {
    return NextResponse.json({ error: 'CRON_SECRET is not configured' }, { status: 500 });
  }

  const authHeader = request.headers.get('authorization');
  const providedSecret = authHeader?.startsWith('Bearer ') ? authHeader.slice(7).trim() : null;

  if (!timingSafeSecretEqual(providedSecret, expectedSecret)) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }

  const sourceParam = new URL(request.url).searchParams.get('source');
  if (sourceParam && !filterAdaptersBySource(sourceParam).valid) {
    return NextResponse.json(
      { error: `Invalid source parameter "${sourceParam}". Valid options: greenhouse, lever, ashby, adzuna, arbeitnow, remotive.` },
      { status: 400 }
    );
  }

  try {
    const summary = await runJobIngestion({ sourceFilter: sourceParam });
    return NextResponse.json(summary, { status: summary.status === 'failed' || summary.status === 'partial' ? 503 : 200 });
  } catch (error) {
    return NextResponse.json(
      { error: error instanceof Error ? error.message : 'Cron job ingestion failed' },
      { status: 500 }
    );
  }
}
