import { NextRequest, NextResponse } from 'next/server';
import { prisma } from '@/lib/prisma';
import { requireAdminSession } from '@/lib/authGuard';
import { getErrorMessage } from '@/lib/errorMessage';

export const dynamic = 'force-dynamic';

/**
 * GET /api/admin/users
 * Admin-only endpoint returning registration stats and sanitized recent signups.
 */
export async function GET(request: NextRequest) {
  const { errorResponse } = await requireAdminSession();
  if (errorResponse) return errorResponse;

  try {
    const searchParams = request.nextUrl.searchParams;
    const q = (searchParams.get('q') || '').trim();
    const limitParam = Number(searchParams.get('limit') || 50);
    const take = Number.isFinite(limitParam) ? Math.min(100, Math.max(1, Math.floor(limitParam))) : 50;

    const now = Date.now();
    const since24h = new Date(now - 24 * 60 * 60 * 1000);
    const since7d = new Date(now - 7 * 24 * 60 * 60 * 1000);
    const since7dDay = new Date(now - 6 * 24 * 60 * 60 * 1000).toISOString().slice(0, 10);
    const since30dDay = new Date(now - 29 * 24 * 60 * 60 * 1000).toISOString().slice(0, 10);

    const whereClause = q
      ? {
          OR: [
            { name: { contains: q, mode: 'insensitive' as const } },
            { email: { contains: q, mode: 'insensitive' as const } },
            { collegeName: { contains: q, mode: 'insensitive' as const } }
          ]
        }
      : undefined;

    const [
      totalUsers,
      newLast24h,
      newLast7d,
      withResumeCount,
      withTelegramCount,
      rows
    ] = await Promise.all([
      prisma.user.count(),
      prisma.user.count({ where: { createdAt: { gte: since24h } } }),
      prisma.user.count({ where: { createdAt: { gte: since7d } } }),
      prisma.user.count({ where: { resumeUrl: { not: null } } }),
      prisma.user.count({ where: { telegramChatId: { not: null } } }),
      prisma.user.findMany({
        where: whereClause,
        orderBy: { createdAt: 'desc' },
        take,
        select: {
          id: true,
          name: true,
          email: true,
          applicationEmail: true,
          collegeName: true,
          degreeBranch: true,
          graduationYear: true,
          readinessScore: true,
          github: true,
          linkedin: true,
          resumeUrl: true,
          telegramChatId: true,
          createdAt: true,
          preferences: {
            select: {
              experienceLevel: true,
              targetRoles: true
            }
          },
          _count: {
            select: {
              applications: true,
              targetCompanies: true
            }
          }
        }
      })
    ]);

    const users = rows.map(u => ({
      id: u.id,
      name: u.name,
      email: u.email,
      applicationEmail: u.applicationEmail,
      collegeName: u.collegeName,
      degreeBranch: u.degreeBranch,
      graduationYear: u.graduationYear,
      readinessScore: u.readinessScore,
      hasGithub: Boolean(u.github),
      hasLinkedin: Boolean(u.linkedin),
      hasResume: Boolean(u.resumeUrl),
      hasTelegram: Boolean(u.telegramChatId),
      experienceLevel: u.preferences?.experienceLevel || null,
      targetRoles: u.preferences?.targetRoles || [],
      applicationsCount: u._count.applications,
      targetCompaniesCount: u._count.targetCompanies,
      createdAt: u.createdAt.toISOString()
    }));

    let funnel7d = { search: 0, detail: 0, apply: 0, save: 0, return: 0 };
    let funnel30d = { search: 0, detail: 0, apply: 0, save: 0, return: 0 };
    try {
      const funnelRows = await prisma.funnelDailyMetric.findMany({
        where: { day: { gte: since30dDay } }
      });
      for (const row of funnelRows) {
        if (row.step in funnel30d) {
          const stepKey = row.step as keyof typeof funnel30d;
          funnel30d[stepKey] += row.count;
          if (row.day >= since7dDay) {
            funnel7d[stepKey] += row.count;
          }
        }
      }
    } catch {
      funnel7d = { search: 0, detail: 0, apply: 0, save: 0, return: 0 };
      funnel30d = { search: 0, detail: 0, apply: 0, save: 0, return: 0 };
    }

    return NextResponse.json(
      {
        stats: {
          totalUsers,
          newLast24h,
          newLast7d,
          withResumeCount,
          withTelegramCount
        },
        funnelMetrics: {
          totals7d: funnel7d,
          totals30d: funnel30d
        },
        users
      },
      {
        headers: {
          'Cache-Control': 'private, no-store, max-age=0'
        }
      }
    );
  } catch (error) {
    return NextResponse.json(
      { error: getErrorMessage(error) || 'Failed to load registered users' },
      { status: 500 }
    );
  }
}
