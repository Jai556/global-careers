import { NextRequest, NextResponse } from 'next/server';
import { prisma } from '@/lib/prisma';
import { authenticateRunnerToken } from '@/lib/auth/getAuthenticatedUser';

/**
 * POST /api/runner/sync
 * Authenticated runner heartbeat & sync. Requires Authorization: Bearer <RUNNER_API_TOKEN>
 * so one user's desktop runner can NEVER access another user's private profile, companies, or queue.
 */
export async function POST(req: NextRequest) {
  try {
    const runnerUser = await authenticateRunnerToken(req);

    if (!runnerUser) {
      return NextResponse.json(
        { error: 'Unauthorized runner. Generate RUNNER_API_TOKEN in your dashboard after signing in with Google.' },
        { status: 401 }
      );
    }

    const user = await prisma.user.findUnique({
      where: { id: runnerUser.id },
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
  } catch (error: any) {
    return NextResponse.json({ error: error.message }, { status: 500 });
  }
}
