import { PrismaClient } from '@prisma/client';

const prisma = new PrismaClient();

async function fixUrls() {
  const jobs = await prisma.job.findMany();
  let updated = 0;
  
  for (const job of jobs) {
    if (!job.application_url.startsWith('http') && !job.application_url.startsWith('https')) {
      await prisma.job.update({
        where: { id: job.id },
        data: { application_url: `https://${job.application_url}` }
      });
      updated++;
    }
  }
  
  console.log(`Updated ${updated} job URLs to include https://`);
}

fixUrls()
  .catch(console.error)
  .finally(() => prisma.$disconnect());
