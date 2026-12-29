import { NextResponse } from 'next/server';
import { prisma } from '@/lib/prisma';
import { requireUserSession } from '@/lib/authGuard';
import { sanitizeUserForClient } from '@/lib/auth/getAuthenticatedUser';
import { getErrorMessage } from '@/lib/errorMessage';

/**
 * GET /api/user/export
 * DPDP/GDPR Right to Data Portability: exports all authenticated user records as downloadable JSON,
 * explicitly stripping internal cryptographic hashes (runnerApiKeyHash, fingerprintHash).
 */
export async function GET() {
  try {
    const { userId, errorResponse } = await requireUserSession();
    if (errorResponse) return errorResponse;

    const userRecord = await prisma.user.findUnique({
      where: { id: userId },
      include: {
        preferences: true,
        targetCompanies: { orderBy: { createdAt: 'desc' } },
        applications: { orderBy: { appliedAt: 'desc' } },
        viewedJobs: {
          orderBy: { viewedAt: 'desc' },
          include: {
            job: {
              select: {
                job_id: true,
                company_name: true,
                job_title: true,
                application_url: true
              }
            }
          }
        }
      }
    });

    if (!userRecord) {
      return NextResponse.json({ error: 'User not found' }, { status: 404 });
    }

    const {
      preferences,
      targetCompanies,
      applications,
      viewedJobs,
      ...rawProfile
    } = userRecord;

    const safeProfile = sanitizeUserForClient(rawProfile);

    let savedSearches: unknown[] = [];
    try {
      savedSearches = await prisma.savedSearch.findMany({
        where: { userId },
        orderBy: { createdAt: 'desc' }
      });
    } catch {
      savedSearches = [];
    }

    const payload = {
      exportedAt: new Date().toISOString(),
      profile: safeProfile,
      preferences,
      savedSearches,
      targetCompanies,
      applications,
      viewedJobs
    };

    return new NextResponse(JSON.stringify(payload, null, 2), {
      status: 200,
      headers: {
        'Content-Type': 'application/json; charset=utf-8',
        'Content-Disposition': 'attachment; filename="my-career-data.json"',
        'Cache-Control': 'private, no-store, max-age=0'
      }
    });
  } catch (error) {
    return NextResponse.json({ error: getErrorMessage(error) || 'Failed to export data' }, { status: 500 });
  }
}
