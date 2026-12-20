import { NextRequest, NextResponse } from 'next/server';
import { prisma } from '@/lib/prisma';
import { requireUserSession } from '@/lib/authGuard';
import { deleteAllUserR2Objects } from '@/lib/r2';
import { getErrorMessage } from '@/lib/errorMessage';

/**
 * DELETE /api/user/account
 * DPDP/GDPR Right to Erasure: requires exact confirmation string, removes all R2 objects under
 * proofs/<userId>/ and resumes/<userId>/, and cascades deletion of the User record in PostgreSQL.
 */
export async function DELETE(req: NextRequest) {
  try {
    const { userId, errorResponse } = await requireUserSession();
    if (errorResponse) return errorResponse;

    const body = await req.json().catch(() => ({}));
    if (body?.confirm !== 'DELETE_MY_ACCOUNT') {
      return NextResponse.json(
        { error: 'Account deletion requires exact confirmation { "confirm": "DELETE_MY_ACCOUNT" }.' },
        { status: 400 }
      );
    }

    const r2Result = await deleteAllUserR2Objects(userId);

    await prisma.$transaction([
      prisma.jobAlertDelivery.deleteMany({ where: { userId } }),
      prisma.user.delete({ where: { id: userId } })
    ]);

    return NextResponse.json({
      deleted: true,
      r2ProofsDeleted: r2Result.proofsDeleted,
      r2ResumesDeleted: r2Result.resumesDeleted,
      r2ObjectsDeleted: r2Result.deletedCount
    });
  } catch (error) {
    return NextResponse.json({ error: getErrorMessage(error) || 'Account deletion failed' }, { status: 500 });
  }
}
