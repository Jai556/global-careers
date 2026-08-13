import { PrismaClient } from '@prisma/client';
import { mockJobs } from '../src/data/mockJobs';

const prisma = new PrismaClient();

async function main() {
  console.log('Starting seed...');
  console.log(`Found ${mockJobs.length} jobs to insert.`);
  
  // Clear existing
  await prisma.job.deleteMany({});
  
  for (const job of mockJobs) {
    const jobData: any = { ...job };
    // Fix dates to actual Date objects
    jobData.posted_date = new Date(jobData.posted_date);
    jobData.last_checked = new Date(jobData.last_checked);
    
    // Ensure arrays exist
    if (!jobData.skills) jobData.skills = [];

    await prisma.job.create({
      data: jobData
    });
  }
  
  console.log('Seed completed successfully.');
}

main()
  .catch(e => {
    console.error(e);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
