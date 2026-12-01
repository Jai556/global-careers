import { NextRequest, NextResponse } from 'next/server';
import { prisma } from '@/lib/prisma';
import { requireSessionUser } from '@/lib/auth/getAuthenticatedUser';

/**
 * GET /api/user/views
 * Returns the authenticated user's persisted job view history from PostgreSQL.
 */
export async function GET() {
  try {
    const { user: sessionUser, errorResponse } = await requireSessionUser();
    if (errorResponse || !sessionUser) return errorResponse!;

    const views = await prisma.viewedJob.findMany({
      where: { userId: sessionUser.id },
      orderBy: { viewedAt: 'desc' },
      take: 50,
      include: {
        job: {
          select: {
            job_id: true,
            job_title: true,
            company_name: true,
            company_website: true,
            application_url: true
          }
        }
      }
    });

    return NextResponse.json({ views });
  } catch (error: any) {
    return NextResponse.json({ error: error.message }, { status: 500 });
  }
}

/**
 * POST /api/user/views
 * Idempotently records/refreshes a viewed job in PostgreSQL for the authenticated user.
 */
export async function POST(req: NextRequest) {
  try {
    const { user: sessionUser, errorResponse } = await requireSessionUser();
    if (errorResponse || !sessionUser) return errorResponse!;

    const body = await req.json();
    const { jobId } = body || {};

    if (!jobId || typeof jobId !== 'string') {
      return NextResponse.json({ error: 'jobId is required' }, { status: 400 });
    }

    const jobExists = await prisma.job.findUnique({
      where: { job_id: jobId },
      select: { job_id: true }
    });

    if (!jobExists) {
      return NextResponse.json({ error: 'Job not found' }, { status: 404 });
    }

    const view = await prisma.viewedJob.upsert({
      where: {
        userId_jobId: {
          userId: sessionUser.id,
          jobId
        }
      },
      update: {
        viewedAt: new Date()
      },
      create: {
        userId: sessionUser.id,
        jobId
      }
    });

    return NextResponse.json({ view });
  } catch (error: any) {
    return NextResponse.json({ error: error.message }, { status: 500 });
  }
}
