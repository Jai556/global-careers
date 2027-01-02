import { NextRequest } from 'next/server';
import { runCronSync } from '@/lib/ingestion/cronSync';

export const dynamic = 'force-dynamic';
export const maxDuration = 300;

/** One source on its own schedule, e.g. /api/cron/sync-jobs/adzuna in vercel.json. */
export async function GET(request: NextRequest, { params }: { params: Promise<{ source: string }> }) {
  return runCronSync(request, (await params).source);
}
