import { NextRequest, NextResponse } from 'next/server';
import { prisma } from '@/lib/prisma';
import { authenticateRunnerRequest } from '@/lib/runnerAuth';
import { getErrorMessage } from '@/lib/errorMessage';

/**
 * POST /api/runner/sync
 * Strictly authenticated via Authorization: Bearer <RUNNER_API_KEY>.
 * Rejects any legacy userEmail / userId impersonation body parameters.
 */
export async function POST(req: NextRequest) {
  try {
    const runnerUser = await authenticateRunnerRequest(req);

    if (!runnerUser) {
      return NextResponse.json(
        { error: 'Unauthorized runner. Generate RUNNER_API_KEY in your dashboard after signing in with Google.' },
        { status: 401 }
      );
    }

    const body = await req.json().catch(() => ({}));
    if (body && (body.userEmail !== undefined || body.userId !== undefined)) {
      return NextResponse.json(
        { error: 'userEmail and userId parameters are not permitted; runner identity is strictly derived from RUNNER_API_KEY.' },
        { status: 400 }
      );
    }

    const headerVersion = req.headers.get('x-runner-version');
    const bodyVersion = typeof body?.runnerVersion === 'string' ? body.runnerVersion : null;
    const runnerVersion = (headerVersion || bodyVersion || '').trim().slice(0, 32) || null;
    const syncedAt = new Date();

    const user = await prisma.user.update({
      where: { id: runnerUser.id },
      data: {
        lastRunnerSyncAt: syncedAt,
        ...(runnerVersion ? { lastRunnerVersion: runnerVersion } : {})
      },
      include: {
        preferences: true,
        targetCompanies: {
          where: { enabled: true }
        },
        applications: {
          where: { status: 'QUEUED' },
          orderBy: { appliedAt: 'asc' },
          take: 25
        }
      }
    });

    if (!user) {
      return NextResponse.json({ error: 'User not found in system' }, { status: 404 });
    }

    const today = new Date().toISOString().split('T')[0];
    const isNewDay = user.lastApplicationDate !== today;
    const currentDailyCount = isNewDay ? 0 : user.dailyApplicationsCount;
    const quotaRemaining = Math.max(0, 15 - currentDailyCount);

    return NextResponse.json({
      success: true,
      user: {
        id: user.id,
        email: user.email,
        applicationEmail: user.applicationEmail || user.email,
        applicationEmailLocked: user.applicationEmailLocked,
        name: user.name,
        phone: user.phone,
        linkedin: user.linkedin,
        github: user.github,
        telegramChatId: user.telegramChatId
      },
      quota: {
        used: currentDailyCount,
        limit: 15,
        remaining: quotaRemaining
      },
      preferences: user.preferences || {
        targetRoles: ['Software Engineer', 'SDE', 'Backend'],
        preferredCities: [],
        workModes: ['remote', 'onsite', 'hybrid'],
        experienceLevel: 'entry'
      },
      targetCompanies: user.targetCompanies,
      queuedJobs: user.applications
    });
  } catch (error) {
    return NextResponse.json({ error: getErrorMessage(error) || 'Internal Server Error' }, { status: 500 });
  }
}
