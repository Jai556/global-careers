import { NextRequest, NextResponse } from 'next/server';
import { prisma } from '@/lib/prisma';
import { requireUserSession } from '@/lib/authGuard';
import { createPresignedViewUrl, isSafeProofObjectKey } from '@/lib/r2';
import { getErrorMessage } from '@/lib/errorMessage';

/**
 * GET /api/user/applications/[id]/proofs
 * Strictly owner-verified. Returns 404 when missing or unowned (never leaks record IDs)
 * and issues 300-second private R2 signed GET URLs with Cache-Control: no-store.
 */
export async function GET(
  _req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const { userId, errorResponse } = await requireUserSession();
    if (errorResponse) return errorResponse;

    const { id } = await context.params;
    const record = await prisma.applicationRecord.findFirst({
      where: { id, userId }
    });

    if (!record) {
      return NextResponse.json({ error: 'Application record not found' }, { status: 404 });
    }

    const resolveKey = async (storedValue?: string | null): Promise<string | null> => {
      if (!isSafeProofObjectKey(storedValue, userId)) {
        return null;
      }
      return await createPresignedViewUrl(storedValue, 300, userId);
    };

    const [preSubmitUrl, codeFilledUrl, finalUrl] = await Promise.all([
      resolveKey(record.preSubmitScreenshot),
      resolveKey(record.codeFilledScreenshot),
      resolveKey(record.finalScreenshot)
    ]);

    return NextResponse.json(
      {
        preSubmitUrl,
        codeFilledUrl,
        finalUrl
      },
      {
        headers: {
          'Cache-Control': 'private, no-store, max-age=0'
        }
      }
    );
  } catch (error) {
    return NextResponse.json({ error: getErrorMessage(error) || 'Failed to resolve proof URLs' }, { status: 500 });
  }
}
