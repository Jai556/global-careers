import { NextRequest, NextResponse } from 'next/server';
import { prisma } from '../../../../lib/prisma';
import { fetchRemotiveJobs } from '../../../../lib/sources/remotive';
import { normalizeRemotiveJob } from '../../../../lib/ingestion/normalizeJob';
import { upsertJob } from '../../../../lib/ingestion/upsertJob';

export async function GET(request: NextRequest) {
  const authHeader = request.headers.get('authorization');
  
  if (authHeader !== `Bearer ${process.env.CRON_SECRET}`) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }

  const syncRun = await prisma.syncRun.create({
    data: {
      sourceName: 'Remotive',
      status: 'RUNNING'
    }
  });

  try {
    // 1. Ensure Remotive Source Exists
    const source = await prisma.jobSource.upsert({
      where: { name: 'Remotive' },
      update: { lastSyncedAt: new Date() },
      create: { name: 'Remotive', baseUrl: 'https://remotive.com' }
    });

    if (!source.enabled) {
      await prisma.syncRun.update({
        where: { id: syncRun.id },
        data: { status: 'SKIPPED', errorMessage: 'Source is disabled', finishedAt: new Date() }
      });
      return NextResponse.json({ error: 'Source is disabled' });
    }

    // 2. Fetch raw jobs
    const rawJobs = await fetchRemotiveJobs();
    
    let createdCount = 0;
    let updatedCount = 0;
    let skippedCount = 0;

    // 3. Process each job
    for (const rawJob of rawJobs) {
      try {
        const normalized = normalizeRemotiveJob(rawJob, source.id);
        
        // Check if it already exists to track created vs updated stats accurately
        const existing = await prisma.job.findUnique({
          where: { sourceId_sourceJobId: { sourceId: source.id, sourceJobId: normalized.sourceJobId! } }
        });

        await upsertJob(normalized);

        if (existing) {
          updatedCount++;
        } else {
          createdCount++;
        }
      } catch (err) {
        console.error(`Error processing job ${rawJob.id}:`, err);
        skippedCount++;
      }
    }

    // 4. Mark stale jobs (seen over 48 hours ago for this source) as expired
    const staleDate = new Date(Date.now() - 48 * 60 * 60 * 1000);
    const expiredRes = await prisma.job.updateMany({
      where: {
        sourceId: source.id,
        lastSeenAt: { lt: staleDate },
        is_expired: false
      },
      data: { is_expired: true }
    });

    // 5. Save Sync Run
    await prisma.syncRun.update({
      where: { id: syncRun.id },
      data: {
        status: 'SUCCESS',
        fetchedCount: rawJobs.length,
        createdCount,
        updatedCount,
        skippedCount,
        expiredCount: expiredRes.count,
        finishedAt: new Date()
      }
    });

    return NextResponse.json({
      source: 'Remotive',
      fetched: rawJobs.length,
      created: createdCount,
      updated: updatedCount,
      skipped: skippedCount,
      expired: expiredRes.count,
      failed: 0
    });

  } catch (error: any) {
    console.error('Sync error:', error);
    await prisma.syncRun.update({
      where: { id: syncRun.id },
      data: {
        status: 'FAILED',
        errorMessage: error.message || 'Unknown error',
        finishedAt: new Date()
      }
    });
    return NextResponse.json({ error: 'Internal Server Error' }, { status: 500 });
  }
}
