import { NextRequest, NextResponse } from 'next/server';
import { prisma } from '../../../../lib/prisma';
import { adapters } from '../../../../lib/sources';
import { upsertJob } from '../../../../lib/ingestion/upsertJob';
import { requireSessionUser } from '../../../../lib/auth/getAuthenticatedUser';

export const dynamic = 'force-dynamic';
export const maxDuration = 300;

export async function POST(request: NextRequest) {
  const authHeader = request.headers.get('authorization');
  const hasCronSecret = Boolean(process.env.CRON_SECRET && authHeader === `Bearer ${process.env.CRON_SECRET}`);

  if (!hasCronSecret) {
    const { errorResponse } = await requireSessionUser();
    if (errorResponse) return errorResponse;
  }

  const syncRun = await prisma.syncRun.create({
    data: { sourceName: 'All Adapters', status: 'RUNNING' }
  });

  const results: any[] = [];
  let totalCreated = 0, totalUpdated = 0, totalSkipped = 0, totalExpired = 0, totalFetched = 0;
  const globalWarnings: string[] = [];

  for (const adapter of adapters) {
    const adapterStats: any = { name: adapter.name, fetched: 0, created: 0, updated: 0, skipped: 0, expired: 0, warnings: [] };

    try {
      const source = await prisma.jobSource.upsert({
        where: { name: adapter.name },
        update: { lastSyncedAt: new Date(), baseUrl: adapter.baseUrl },
        create: { name: adapter.name, baseUrl: adapter.baseUrl }
      });

      if (!source.enabled) {
        adapterStats.warnings.push('Source disabled');
        results.push(adapterStats);
        continue;
      }

      const fetchedAt = new Date();
      const { jobs, warnings } = await adapter.fetchAndNormalize({ fetchedAt, sourceId: source.id });
      adapterStats.warnings.push(...warnings);
      adapterStats.fetched = jobs.length;
      totalFetched += jobs.length;

      for (const normalizedJob of jobs) {
        try {
          const existing = await prisma.job.findUnique({
            where: { sourceId_sourceJobId: { sourceId: source.id, sourceJobId: normalizedJob.sourceJobId } }
          });
          await upsertJob(normalizedJob);
          if (existing) { adapterStats.updated++; totalUpdated++; }
          else { adapterStats.created++; totalCreated++; }
        } catch (err: any) {
          adapterStats.skipped++;
          totalSkipped++;
        }
      }

      // Only mark stale if fetch was successful
      if (jobs.length > 0) {
        const staleDate = new Date(Date.now() - 48 * 60 * 60 * 1000);
        const expiredRes = await prisma.job.updateMany({
          where: { sourceId: source.id, lastSeenAt: { lt: staleDate }, is_expired: false },
          data: { is_expired: true }
        });
        adapterStats.expired = expiredRes.count;
        totalExpired += expiredRes.count;
      }

    } catch (error: any) {
      adapterStats.warnings.push(`Critical Error: ${error.message}`);
      globalWarnings.push(`${adapter.name} failed: ${error.message}`);
    }

    results.push(adapterStats);
  }

  const isCompleteFailure = results.every(r => r.fetched === 0);
  await prisma.syncRun.update({
    where: { id: syncRun.id },
    data: {
      status: isCompleteFailure ? 'FAILED' : globalWarnings.length > 0 ? 'PARTIAL' : 'SUCCESS',
      fetchedCount: totalFetched,
      createdCount: totalCreated,
      updatedCount: totalUpdated,
      skippedCount: totalSkipped,
      expiredCount: totalExpired,
      errorMessage: globalWarnings.join(' | ') || null,
      finishedAt: new Date()
    }
  });

  return NextResponse.json({
    status: isCompleteFailure ? 'failed' : 'completed',
    fetched: totalFetched,
    created: totalCreated,
    updated: totalUpdated,
    skipped: totalSkipped,
    sources: results
  });
}
