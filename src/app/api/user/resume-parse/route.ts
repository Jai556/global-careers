import { NextRequest } from 'next/server';
import { handleUserResumeUpload } from '@/lib/resume/processResumeUpload';

export const dynamic = 'force-dynamic';
export const maxDuration = 60;

/**
 * POST /api/user/resume-parse
 * Backwards-compatible alias delegating to the hardened PDF resume uploader & parser.
 */
export async function POST(req: NextRequest) {
  return handleUserResumeUpload(req);
}
