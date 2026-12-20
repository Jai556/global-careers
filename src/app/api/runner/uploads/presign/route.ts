import crypto from 'crypto';
import { NextRequest, NextResponse } from 'next/server';
import { authenticateRunnerRequest } from '@/lib/runnerAuth';
import { createPresignedUploadUrl } from '@/lib/r2';
import { getErrorMessage } from '@/lib/errorMessage';

const VALID_STAGES = new Set(['preSubmit', 'codeFilled', 'final']);
const VALID_CONTENT_TYPES: Record<string, string> = {
  'image/png': 'png',
  'image/jpeg': 'jpg',
  'image/webp': 'webp'
};

/**
 * POST /api/runner/uploads/presign
 * Authenticated via RUNNER_API_KEY. Returns a short-lived R2 presigned PUT URL and scoped objectKey.
 */
export async function POST(req: NextRequest) {
  try {
    const runnerUser = await authenticateRunnerRequest(req);
    if (!runnerUser) {
      return NextResponse.json({ error: 'Unauthorized runner key' }, { status: 401 });
    }

    const body = await req.json();
    const { stage, contentType = 'image/png' } = body || {};

    if (!stage || !VALID_STAGES.has(stage)) {
      return NextResponse.json(
        { error: 'Invalid stage. Expected "preSubmit", "codeFilled", or "final".' },
        { status: 400 }
      );
    }

    const ext = VALID_CONTENT_TYPES[String(contentType).toLowerCase()];
    if (!ext) {
      return NextResponse.json(
        { error: 'Invalid contentType. Expected "image/png", "image/jpeg", or "image/webp".' },
        { status: 400 }
      );
    }

    const batchId = crypto.randomUUID();
    const objectKey = `proofs/${runnerUser.id}/${batchId}/${stage}.${ext}`;
    const uploadUrl = await createPresignedUploadUrl(objectKey, contentType, 300);

    return NextResponse.json({ uploadUrl, objectKey });
  } catch (error) {
    return NextResponse.json({ error: getErrorMessage(error) || 'Failed to generate presigned URL' }, { status: 500 });
  }
}
