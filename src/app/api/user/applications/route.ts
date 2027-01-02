import { NextRequest, NextResponse } from 'next/server';
import { prisma } from '@/lib/prisma';
import { requireUserSession, requireUserOrRunner } from '@/lib/authGuard';
import { getErrorMessage } from '@/lib/errorMessage';

const MAX_DAILY_APPLICATIONS = 15;

function normalizeDriveType(raw?: unknown): 'ON_CAMPUS' | 'OFF_CAMPUS' | 'GLOBAL' {
  const clean = typeof raw === 'string' ? raw.trim().toUpperCase() : '';
  return clean === 'ON_CAMPUS' || clean === 'GLOBAL' ? clean : 'OFF_CAMPUS';
}

function getTodayUtcString(): string {
  return new Date().toISOString().split('T')[0];
}

/**
 * GET /api/user/applications
 * Returns unified AUTO + MANUAL application history and daily quota status from PostgreSQL.
 */
export async function GET() {
  try {
    const { userId, user: sessionUser, errorResponse } = await requireUserSession();
    if (errorResponse || !sessionUser) return errorResponse!;

    const applications = await prisma.applicationRecord.findMany({
      where: { userId },
      orderBy: { appliedAt: 'desc' }
    });

    const today = getTodayUtcString();
    const isNewDay = sessionUser.lastApplicationDate !== today;
    const currentDailyCount = isNewDay ? 0 : sessionUser.dailyApplicationsCount;

    return NextResponse.json({
      applications,
      dailyQuota: {
        used: currentDailyCount,
        limit: MAX_DAILY_APPLICATIONS,
        remaining: Math.max(0, MAX_DAILY_APPLICATIONS - currentDailyCount)
      }
    });
  } catch (error) {
    return NextResponse.json({ error: getErrorMessage(error) || 'Internal Server Error' }, { status: 500 });
  }
}

/**
 * POST /api/user/applications
 * Handles QUEUED jobs, MANUAL portal redirects, and autonomous runner submissions.
 * Enforces an atomic 15/day quota under PostgreSQL SELECT ... FOR UPDATE row locking
 * strictly for (status === 'SUBMITTED' && source === 'AUTO').
 */
export async function POST(req: NextRequest) {
  try {
    const authRes = await requireUserOrRunner(req);
    if (authRes.errorResponse || !authRes.user) return authRes.errorResponse!;

    const activeUser = authRes.user;
    const isRunner = authRes.authType === 'runner';

    const body = await req.json();
    const {
      applicationId,
      jobId,
      company,
      title,
      url,
      status = 'SUBMITTED',
      source = isRunner ? 'AUTO' : status === 'QUEUED' ? 'AUTO' : 'MANUAL',
      driveType,
      notes,
      failureReason,
      preSubmitScreenshot,
      codeFilledScreenshot,
      finalScreenshot
    } = body || {};

    if (!company || !url) {
      return NextResponse.json({ error: 'company and url are required' }, { status: 400 });
    }

    const normalizedSource = String(source).toUpperCase() === 'MANUAL' ? 'MANUAL' : 'AUTO';
    const normalizedStatus = String(status).toUpperCase();
    const normalizedDriveType = normalizeDriveType(driveType);
    const cleanNotes = typeof notes === 'string' && notes.trim() ? notes.trim().slice(0, 1000) : null;
    const cleanFailureReason =
      normalizedStatus === 'SUBMITTED'
        ? null
        : typeof failureReason === 'string' && failureReason.trim()
        ? failureReason.trim().slice(0, 1000)
        : null;

    // Prevent web users from faking autonomous proof submissions directly
    if (!isRunner && normalizedSource === 'AUTO' && normalizedStatus !== 'QUEUED') {
      return NextResponse.json(
        { error: 'Only an authenticated desktop runner may record autonomous submissions.' },
        { status: 403 }
      );
    }

    // Saving a job that is already saved or applied to must not add a second row
    if (normalizedStatus === 'QUEUED') {
      const existingQueued = await prisma.applicationRecord.findFirst({
        where: {
          userId: activeUser.id,
          url,
          status: { in: ['QUEUED', 'SUBMITTED', 'COMPLETED', 'INTERVIEW', 'SELECTED'] }
        }
      });

      if (existingQueued) {
        return NextResponse.json({
          application: existingQueued,
          alreadyQueued: true
        });
      }
    }

    // Deduplicate duplicate manual external-apply clicks for an already applied URL
    if (!isRunner && normalizedSource === 'MANUAL' && normalizedStatus === 'SUBMITTED') {
      const existingApplied = await prisma.applicationRecord.findFirst({
        where: {
          userId: activeUser.id,
          url,
          status: { in: ['SUBMITTED', 'COMPLETED', 'INTERVIEW', 'SELECTED'] }
        }
      });

      if (existingApplied) {
        return NextResponse.json({
          application: existingApplied,
          alreadyApplied: true
        });
      }
    }

    const txResult = await prisma.$transaction(
      async (tx) => {
        const lockedUsers = await tx.$queryRaw<
          Array<{ id: string; dailyApplicationsCount: number; lastApplicationDate: string | null }>
        >`SELECT id, "dailyApplicationsCount", "lastApplicationDate" FROM "User" WHERE id = ${activeUser.id} FOR UPDATE`;

        if (!lockedUsers || lockedUsers.length === 0) {
          return { statusCode: 404 as const, body: { error: 'User not found' } };
        }

        const userRow = lockedUsers[0];
        const todayUtc = getTodayUtcString();
        const usedBefore = userRow.lastApplicationDate !== todayUtc ? 0 : userRow.dailyApplicationsCount;
        const consumesQuota = normalizedStatus === 'SUBMITTED' && normalizedSource === 'AUTO';

        if (consumesQuota && usedBefore >= MAX_DAILY_APPLICATIONS) {
          return {
            statusCode: 429 as const,
            body: {
              error: 'Daily limit reached (15 per day). You can still apply manually on company websites.',
              dailyQuota: {
                used: usedBefore,
                limit: MAX_DAILY_APPLICATIONS,
                remaining: 0
              }
            }
          };
        }

        const existingQueued =
          normalizedStatus !== 'QUEUED'
            ? applicationId
              ? await tx.applicationRecord.findFirst({
                  where: { id: applicationId, userId: activeUser.id }
                })
              : await tx.applicationRecord.findFirst({
                  where: { userId: activeUser.id, url, status: 'QUEUED' }
                })
            : null;

        const application = existingQueued
          ? await tx.applicationRecord.update({
              where: { id: existingQueued.id },
              data: {
                status: normalizedStatus,
                source: normalizedSource,
                driveType: driveType !== undefined ? normalizedDriveType : existingQueued.driveType,
                notes: cleanNotes !== null ? cleanNotes : existingQueued.notes,
                failureReason: cleanFailureReason,
                preSubmitScreenshot: preSubmitScreenshot ?? existingQueued.preSubmitScreenshot,
                codeFilledScreenshot: codeFilledScreenshot ?? existingQueued.codeFilledScreenshot,
                finalScreenshot: finalScreenshot ?? existingQueued.finalScreenshot,
                appliedAt: new Date()
              }
            })
          : await tx.applicationRecord.create({
              data: {
                userId: activeUser.id,
                jobId: jobId || `job_${Date.now()}`,
                company,
                title: title || 'Target Position',
                url,
                status: normalizedStatus,
                source: normalizedSource,
                driveType: normalizedDriveType,
                notes: cleanNotes,
                failureReason: cleanFailureReason,
                preSubmitScreenshot: preSubmitScreenshot || null,
                codeFilledScreenshot: codeFilledScreenshot || null,
                finalScreenshot: finalScreenshot || null
              }
            });

        const nextCount = consumesQuota ? usedBefore + 1 : usedBefore;

        if (consumesQuota || userRow.lastApplicationDate !== todayUtc) {
          await tx.user.update({
            where: { id: activeUser.id },
            data: {
              dailyApplicationsCount: nextCount,
              lastApplicationDate: todayUtc
            }
          });
        }

        return {
          statusCode: 201 as const,
          body: {
            application,
            dailyQuota: {
              used: nextCount,
              limit: MAX_DAILY_APPLICATIONS,
              remaining: Math.max(0, MAX_DAILY_APPLICATIONS - nextCount)
            }
          }
        };
      },
      { maxWait: 60000, timeout: 60000 }
    );

    return NextResponse.json(txResult.body, { status: txResult.statusCode });
  } catch (error) {
    return NextResponse.json({ error: getErrorMessage(error) || 'Internal Server Error' }, { status: 500 });
  }
}

/**
 * PATCH /api/user/applications
 * Updates tracking stage (e.g. Saved -> Applied -> Interviewing -> Selected -> Rejected)
 * strictly for an application owned by the authenticated session user.
 */
export async function PATCH(req: NextRequest) {
  try {
    const { userId, errorResponse } = await requireUserSession();
    if (errorResponse) return errorResponse;

    const body = await req.json();
    const id = typeof body?.id === 'string' ? body.id.trim() : '';
    const rawStatus = typeof body?.status === 'string' ? body.status.trim().toUpperCase() : '';
    const hasStatus = Boolean(rawStatus);
    const hasDriveType = body?.driveType !== undefined;
    const hasNotes = body?.notes !== undefined;
    const allowedStatuses = new Set(['QUEUED', 'SUBMITTED', 'INTERVIEW', 'SELECTED', 'REJECTED']);

    if (!id || (hasStatus && !allowedStatuses.has(rawStatus)) || (!hasStatus && !hasDriveType && !hasNotes)) {
      return NextResponse.json(
        { error: 'Valid application id and status (QUEUED, SUBMITTED, INTERVIEW, SELECTED, REJECTED), driveType, or notes are required.' },
        { status: 400 }
      );
    }

    const existing = await prisma.applicationRecord.findFirst({
      where: { id, userId }
    });

    if (!existing) {
      return NextResponse.json({ error: 'Application record not found' }, { status: 404 });
    }

    const effectiveStatus = hasStatus ? rawStatus : existing.status;

    // Never allow a queued entry promoted via the web UI to pose as an autonomous runner submission
    const nextSource =
      existing.source === 'AUTO' && existing.status === 'QUEUED' && effectiveStatus !== 'QUEUED'
        ? 'MANUAL'
        : existing.source;

    const updated = await prisma.applicationRecord.update({
      where: { id: existing.id },
      data: {
        status: effectiveStatus,
        source: nextSource,
        ...(hasDriveType ? { driveType: normalizeDriveType(body.driveType) } : {}),
        ...(hasNotes ? { notes: typeof body.notes === 'string' && body.notes.trim() ? body.notes.trim().slice(0, 1000) : null } : {}),
        ...(existing.status === 'QUEUED' && effectiveStatus === 'SUBMITTED' ? { appliedAt: new Date() } : {})
      }
    });

    return NextResponse.json({ application: updated });
  } catch (error) {
    return NextResponse.json({ error: getErrorMessage(error) || 'Internal Server Error' }, { status: 500 });
  }
}

/**
 * DELETE /api/user/applications?id=...
 * Removes an owned application record.
 */
export async function DELETE(req: NextRequest) {
  try {
    const { userId, errorResponse } = await requireUserSession();
    if (errorResponse) return errorResponse;

    const { searchParams } = new URL(req.url);
    const id = searchParams.get('id');

    if (!id) {
      return NextResponse.json({ error: 'Application ID is required' }, { status: 400 });
    }

    const res = await prisma.applicationRecord.deleteMany({
      where: { id, userId }
    });

    if (res.count === 0) {
      return NextResponse.json({ error: 'Application record not found' }, { status: 404 });
    }

    return NextResponse.json({ success: true });
  } catch (error) {
    return NextResponse.json({ error: getErrorMessage(error) || 'Internal Server Error' }, { status: 500 });
  }
}
