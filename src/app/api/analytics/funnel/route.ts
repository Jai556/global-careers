import { NextRequest, NextResponse } from 'next/server';
import { prisma } from '@/lib/prisma';
import { requireAdminSession } from '@/lib/authGuard';
import { getErrorMessage } from '@/lib/errorMessage';

export const dynamic = 'force-dynamic';

const VALID_STEPS = new Set(['search', 'detail', 'apply', 'save', 'return']);

function isMissingFunnelTable(err: unknown): boolean {
  if (typeof err === 'object' && err !== null && 'code' in err && (err as { code?: unknown }).code === 'P2021') {
    return true;
  }
  return (getErrorMessage(err) || '').includes('FunnelDailyMetric');
}

function utcDayOffset(daysAgo: number): string {
  const dt = new Date(Date.now() - daysAgo * 24 * 60 * 60 * 1000);
  return dt.toISOString().slice(0, 10);
}

/**
 * POST /api/analytics/funnel
 * Records anonymous aggregate daily UTC step counts (search, detail, apply, save, return)
 * with zero cookies, user IDs, IP storage, or personal search terms. Honors DNT/GPC headers.
 */
export async function POST(req: NextRequest) {
  if (req.headers.get('dnt') === '1' || req.headers.get('sec-gpc') === '1') {
    return NextResponse.json({ ok: true, skipped: 'privacy_header' });
  }

  const body = await req.json().catch(() => ({}));
  const step = typeof body?.step === 'string' ? body.step.trim().toLowerCase() : '';
  if (!VALID_STEPS.has(step)) {
    return NextResponse.json({ error: 'Invalid funnel step' }, { status: 400 });
  }

  const day = new Date().toISOString().slice(0, 10);

  try {
    await prisma.funnelDailyMetric.upsert({
      where: { day_step: { day, step } },
      create: { day, step, count: 1 },
      update: { count: { increment: 1 } }
    });
    return NextResponse.json({ ok: true, day, step });
  } catch (err) {
    if (isMissingFunnelTable(err)) {
      return NextResponse.json({ ok: false, skipped: 'table_unavailable' });
    }
    return NextResponse.json({ error: 'Could not record funnel metric' }, { status: 500 });
  }
}

/**
 * GET /api/analytics/funnel
 * Admin-only summary of aggregate anonymous conversion funnel counts (last 7 and 30 UTC days).
 */
export async function GET() {
  const { errorResponse } = await requireAdminSession();
  if (errorResponse) return errorResponse;

  const since7d = utcDayOffset(6);
  const since30d = utcDayOffset(29);

  try {
    const rows = await prisma.funnelDailyMetric.findMany({
      where: { day: { gte: since30d } },
      orderBy: { day: 'desc' }
    });

    const totals30d = { search: 0, detail: 0, apply: 0, save: 0, return: 0 };
    const totals7d = { search: 0, detail: 0, apply: 0, save: 0, return: 0 };

    for (const row of rows) {
      if (row.step in totals30d) {
        const key = row.step as keyof typeof totals30d;
        totals30d[key] += row.count;
        if (row.day >= since7d) {
          totals7d[key] += row.count;
        }
      }
    }

    return NextResponse.json({
      totals7d,
      totals30d,
      daily: rows
    });
  } catch (err) {
    if (isMissingFunnelTable(err)) {
      return NextResponse.json({
        totals7d: { search: 0, detail: 0, apply: 0, save: 0, return: 0 },
        totals30d: { search: 0, detail: 0, apply: 0, save: 0, return: 0 },
        daily: [],
        degraded: true
      });
    }
    return NextResponse.json({ error: 'Failed to load funnel metrics' }, { status: 500 });
  }
}
