import { NextRequest, NextResponse } from 'next/server';
import { prisma } from '@/lib/prisma';
import { requireSessionUser } from '@/lib/auth/getAuthenticatedUser';
import { createPresignedViewUrl, isSafeProofObjectKey } from '@/lib/r2';

/**
 * GET /api/user/applications/[id]/proofs
 * Verifies ownership and returns short-lived signed R2 GET URLs for stored proof keys
 * (returning null safely for legacy local paths).
 */
export async function GET(
  _req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const { user: sessionUser, errorResponse } = await requireSessionUser();
    if (errorResponse || !sessionUser) return errorResponse!;

    const { id } = await context.params;
    const record = await prisma.applicationRecord.findUnique({
      where: { id }
    });

    if (!record) {
      return NextResponse.json({ error: 'Application record not found' }, { status: 404 });
    }

    if (record.userId !== sessionUser.id) {
      return NextResponse.json({ error: 'Forbidden: cannot access another user proofs' }, { status: 403 });
    }

    const resolveKey = async (storedValue?: string | null): Promise<string | null> => {
      if (!isSafeProofObjectKey(storedValue)) {
        return null;
      }
      return await createPresignedViewUrl(storedValue, 300);
    };

    const [preSubmitUrl, codeFilledUrl, finalUrl] = await Promise.all([
      resolveKey(record.preSubmitScreenshot),
      resolveKey(record.codeFilledScreenshot),
      resolveKey(record.finalScreenshot)
    ]);

    return NextResponse.json({
      preSubmitUrl,
      codeFilledUrl,
      finalUrl
    });
  } catch (error: any) {
    return NextResponse.json({ error: error.message || 'Failed to resolve proof URLs' }, { status: 500 });
  }
}
