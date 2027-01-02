import { NextRequest } from 'next/server';
import { runCronSync } from '@/lib/ingestion/cronSync';

export const dynamic = 'force-dynamic';
export const maxDuration = 300;

export async function GET(request: NextRequest) {
  return runCronSync(request, request.nextUrl.searchParams.get('source'));
}
