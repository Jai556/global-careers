const { PrismaClient } = require('@prisma/client');
const fs = require('fs');

const prisma = new PrismaClient();

async function main() {
  console.log('Starting seed...');
  
  // Extract jobs from mockJobs.ts by parsing the array
  const mockFile = fs.readFileSync('src/data/mockJobs.ts', 'utf8');
  // It looks like: export const mockJobs: Job[] = [ ... ];
  const jsonStr = mockFile.substring(mockFile.indexOf('['), mockFile.lastIndexOf(']') + 1);
  const jobs = JSON.parse(jsonStr);
  
  console.log(`Found ${jobs.length} jobs to insert.`);
  
  // Clear existing
  await prisma.job.deleteMany({});
  
  for (const job of jobs) {
    const jobData = { ...job };
    // Fix dates to actual Date objects
    jobData.posted_date = new Date(jobData.posted_date);
    jobData.last_checked = new Date(jobData.last_checked);
    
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
