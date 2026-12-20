import { NextRequest, NextResponse } from 'next/server';
import { timingSafeSecretEqual } from '@/lib/security';
import { pollWatchedBoardsBatch } from '@/lib/monitors/boardPoller';

export const dynamic = 'force-dynamic';
export const maxDuration = 300;

async function handlePollRequest(request: NextRequest) {
  const expectedSecret = process.env.CRON_SECRET;
  if (!expectedSecret) {
    return NextResponse.json({ error: 'CRON_SECRET is not configured' }, { status: 500 });
  }

  const authHeader = request.headers.get('authorization');
  const providedSecret = authHeader?.startsWith('Bearer ') ? authHeader.slice(7).trim() : null;
  if (!timingSafeSecretEqual(providedSecret, expectedSecret)) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }

  const batchParam = new URL(request.url).searchParams.get('batch');
  const batchSize = batchParam ? Math.min(80, Math.max(1, Number(batchParam) || 35)) : 35;

  try {
    const summary = await pollWatchedBoardsBatch({ batchSize, dispatchAlerts: false });
    return NextResponse.json(summary, { status: summary.boardsFailed > 0 ? 503 : 200 });
  } catch (error) {
    return NextResponse.json(
      { error: error instanceof Error ? error.message : 'Startup board poll failed' },
      { status: 500 }
    );
  }
}

export async function GET(request: NextRequest) {
  return handlePollRequest(request);
}

export async function POST(request: NextRequest) {
  return handlePollRequest(request);
}
