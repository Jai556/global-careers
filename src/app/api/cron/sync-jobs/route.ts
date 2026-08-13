import { NextRequest, NextResponse } from 'next/server';
import { prisma } from '../../../../lib/prisma';
import { adapters } from '../../../../lib/sources';
import { upsertJob } from '../../../../lib/ingestion/upsertJob';

export const dynamic = 'force-dynamic';
export const maxDuration = 300; // Allow Vercel to run up to 5 mins

export async function GET(request: NextRequest) {
  const authHeader = request.headers.get('authorization');
  
  if (authHeader !== `Bearer ${process.env.CRON_SECRET}`) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }

  const syncRun = await prisma.syncRun.create({
    data: {
      sourceName: 'All Adapters',
      status: 'RUNNING'
    }
  });

  const results: any[] = [];
  let globalWarnings: string[] = [];
  let totalCreated = 0;
  let totalUpdated = 0;
  let totalSkipped = 0;
  let totalExpired = 0;
  let totalFetched = 0;

  for (const adapter of adapters) {
    let adapterStats = {
      name: adapter.name,
      fetched: 0,
      created: 0,
      updated: 0,
      skipped: 0,
      expired: 0,
      warnings: [] as string[]
    };

    try {
      // 1. Ensure Source Exists
      const source = await prisma.jobSource.upsert({
        where: { name: adapter.name },
        update: { lastSyncedAt: new Date(), baseUrl: adapter.baseUrl },
        create: { name: adapter.name, baseUrl: adapter.baseUrl }
      });

      if (!source.enabled) {
        adapterStats.warnings.push('Source is disabled in DB');
        results.push(adapterStats);
        continue;
      }

      // 2. Fetch and Normalize
      const fetchedAt = new Date();
      const { jobs, warnings } = await adapter.fetchAndNormalize({
        fetchedAt,
        sourceId: source.id
      });

      adapterStats.warnings.push(...warnings);
      adapterStats.fetched = jobs.length;
      totalFetched += jobs.length;

      // 3. Process each job
      for (const normalizedJob of jobs) {
        try {
          const existing = await prisma.job.findUnique({
            where: { sourceId_sourceJobId: { sourceId: source.id, sourceJobId: normalizedJob.sourceJobId } }
          });

          await upsertJob(normalizedJob);

          if (existing) {
            adapterStats.updated++;
            totalUpdated++;
          } else {
            adapterStats.created++;
            totalCreated++;
          }
        } catch (err: any) {
          console.error(`Error processing job ${normalizedJob.sourceJobId}:`, err);
          adapterStats.skipped++;
          totalSkipped++;
          adapterStats.warnings.push(`DB Error on job ${normalizedJob.sourceJobId}: ${err.message}`);
        }
      }

      // 4. Mark stale jobs only if fetch was totally successful
      const staleDate = new Date(Date.now() - 48 * 60 * 60 * 1000);
      const expiredRes = await prisma.job.updateMany({
        where: {
          sourceId: source.id,
          lastSeenAt: { lt: staleDate },
          is_expired: false
        },
        data: { is_expired: true }
      });

      adapterStats.expired = expiredRes.count;
      totalExpired += expiredRes.count;

    } catch (error: any) {
      console.error(`Adapter ${adapter.name} failed entirely:`, error);
      adapterStats.warnings.push(`Critical Adapter Error: ${error.message}`);
      globalWarnings.push(`Adapter ${adapter.name} failed: ${error.message}`);
    }

    results.push(adapterStats);
  }

  // 5. Finalize Sync Run
  const isCompleteFailure = results.every(r => r.fetched === 0 && r.warnings.length > 0);
  
  await prisma.syncRun.update({
    where: { id: syncRun.id },
    data: {
      status: isCompleteFailure ? 'FAILED' : (globalWarnings.length > 0 ? 'PARTIAL' : 'SUCCESS'),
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
    status: isCompleteFailure ? "failed" : "completed",
    sources: results
  });
}
