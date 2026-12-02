import { NextRequest } from 'next/server';
import { handleUserResumeUpload } from '@/lib/resume/processResumeUpload';

export const dynamic = 'force-dynamic';
export const maxDuration = 60;

/**
 * POST /api/user/resume
 * Accepts a single `.pdf` upload (max 5 MB, MIME + %PDF- magic header validated, 10/hr rate-limited),
 * stores the private PDF at `resumes/${userId}/resume.pdf` in Cloudflare R2,
 * extracts plaintext + skills/links/phone, and updates User.
 */
export async function POST(req: NextRequest) {
  return handleUserResumeUpload(req);
}
