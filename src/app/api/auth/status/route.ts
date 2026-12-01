import { NextResponse } from 'next/server';
import { isGoogleOAuthConfigured } from '@/auth';

export const dynamic = 'force-dynamic';

/**
 * GET /api/auth/status
 * Reports public (non-secret) auth configuration status to the UI.
 */
export async function GET() {
  return NextResponse.json({
    googleConfigured: isGoogleOAuthConfigured
  });
}
