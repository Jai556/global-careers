import { NextRequest, NextResponse } from 'next/server';
import { authenticateRunnerRequest } from '@/lib/runnerAuth';
import { createPresignedResumeViewUrl, isSafeResumeObjectKey } from '@/lib/r2';
import { getErrorMessage } from '@/lib/errorMessage';

export const dynamic = 'force-dynamic';

/**
 * GET /api/runner/resume
 * Authenticated via RUNNER_API_KEY. Issues a short-lived (300s) presigned R2 GET URL
 * so the desktop runner can download the candidate's private PDF resume without manual local paths.
 */
export async function GET(req: NextRequest) {
  try {
    const runnerUser = await authenticateRunnerRequest(req);
    if (!runnerUser) {
      return NextResponse.json({ error: 'Unauthorized runner key' }, { status: 401 });
    }

    const resumeKey = runnerUser.resumeUrl;
    if (!isSafeResumeObjectKey(resumeKey, runnerUser.id)) {
      return NextResponse.json(
        { error: 'No PDF resume uploaded yet. Upload your PDF resume in Dashboard -> Profile & Resume.' },
        { status: 404 }
      );
    }

    const downloadUrl = await createPresignedResumeViewUrl(resumeKey, 300, runnerUser.id);
    if (!downloadUrl) {
      return NextResponse.json(
        { error: 'Cloudflare R2 storage is unavailable to sign resume download.' },
        { status: 503 }
      );
    }

    return NextResponse.json(
      {
        downloadUrl,
        objectKey: resumeKey,
        expiresInSeconds: 300
      },
      {
        status: 200,
        headers: {
          'Cache-Control': 'private, no-store, max-age=0'
        }
      }
    );
  } catch (error) {
    return NextResponse.json(
      { error: getErrorMessage(error) || 'Failed to generate resume download URL' },
      { status: 500 }
    );
  }
}
