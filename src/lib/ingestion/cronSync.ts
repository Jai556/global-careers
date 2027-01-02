import { NextRequest, NextResponse } from 'next/server';
import { timingSafeSecretEqual } from '@/lib/security';
import { filterAdaptersBySource, runJobIngestion, SYNC_TIME_BUDGET_MS } from './syncJobs';

/** Runs a scheduled sync of every source, or of one, for callers holding the cron secret. */
export async function runCronSync(request: NextRequest, sourceParam: string | null) {
  const expectedSecret = process.env.CRON_SECRET;
  if (!expectedSecret) {
    return NextResponse.json({ error: 'CRON_SECRET is not configured' }, { status: 500 });
  }

  const authHeader = request.headers.get('authorization');
  const providedSecret = authHeader?.startsWith('Bearer ') ? authHeader.slice(7).trim() : null;

  if (!timingSafeSecretEqual(providedSecret, expectedSecret)) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }

  if (sourceParam && !filterAdaptersBySource(sourceParam).valid) {
    return NextResponse.json(
      { error: `Invalid source parameter "${sourceParam}". Valid options: greenhouse, lever, ashby, adzuna, arbeitnow, remotive.` },
      { status: 400 }
    );
  }

  try {
    const summary = await runJobIngestion({ sourceFilter: sourceParam, timeBudgetMs: SYNC_TIME_BUDGET_MS });
    return NextResponse.json(summary, { status: summary.status === 'failed' || summary.status === 'partial' ? 503 : 200 });
  } catch (error) {
    return NextResponse.json(
      { error: error instanceof Error ? error.message : 'Cron job ingestion failed' },
      { status: 500 }
    );
  }
}
