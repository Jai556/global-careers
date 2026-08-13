import { PrismaClient } from '@prisma/client';
import { fetchRemotiveJobs } from './src/lib/sources/remotive';
import { normalizeRemotiveJob } from './src/lib/ingestion/normalizeJob';
import { upsertJob } from './src/lib/ingestion/upsertJob';

const prisma = new PrismaClient();

async function main() {
  const stats = await prisma.job.groupBy({
    by: ['source_name'],
    _count: true
  });
  console.log("Current stats:", stats);

  const remotiveJobs = stats.find(s => s.source_name === 'Remotive')?._count || 0;
  if (remotiveJobs === 0) {
    console.log("No Remotive jobs found in DB. Syncing some first so the DB isn't empty!");
    
    const source = await prisma.jobSource.upsert({
      where: { name: 'Remotive' },
      update: { lastSyncedAt: new Date() },
      create: { name: 'Remotive', baseUrl: 'https://remotive.com' }
    });

    const rawJobs = await fetchRemotiveJobs();
    
    // Only insert a subset (e.g., 50) for speed right now
    for (const rawJob of rawJobs.slice(0, 50)) {
      try {
        const normalized = normalizeRemotiveJob(rawJob, source.id);
        await upsertJob(normalized);
      } catch(e) {
        // ignore errors
      }
    }
    console.log("Finished syncing 50 Remotive jobs.");
  }

  console.log("Deleting Mock Jobs...");
  const deleted = await prisma.job.deleteMany({
    where: { source_name: 'Company careers page' }
  });
  console.log(`Deleted ${deleted.count} mock jobs.`);

  const newStats = await prisma.job.groupBy({
    by: ['source_name'],
    _count: true
  });
  console.log("New stats:", newStats);
}

main().catch(console.error).finally(() => prisma.$disconnect());
