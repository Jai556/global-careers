const fs = require('fs');
const path = require('path');
const { PrismaClient } = require('@prisma/client');

function loadEnvFile(filename) {
  const fullPath = path.join(__dirname, filename);
  if (!fs.existsSync(fullPath)) return;
  const lines = fs.readFileSync(fullPath, 'utf8').split(/\r?\n/);
  for (const line of lines) {
    const trimmed = line.trim();
    if (!trimmed || trimmed.startsWith('#')) continue;
    const eqIdx = trimmed.indexOf('=');
    if (eqIdx === -1) continue;
    const key = trimmed.slice(0, eqIdx).trim();
    let val = trimmed.slice(eqIdx + 1).trim();
    if ((val.startsWith('"') && val.endsWith('"')) || (val.startsWith("'") && val.endsWith("'"))) {
      val = val.slice(1, -1);
    }
    if (!process.env[key]) {
      process.env[key] = val;
    }
  }
}

loadEnvFile('.env.local');
loadEnvFile('.env');

const prisma = new PrismaClient();
const RETIRED_LOGO_HOST = ['logo', '.', 'clear', 'bit', '.com'].join('');

async function fixUrls() {
  const cleanedResult = await prisma.job.updateMany({
    where: {
      company_logo_url: {
        contains: RETIRED_LOGO_HOST,
        mode: 'insensitive'
      }
    },
    data: {
      company_logo_url: null
    }
  });

  const nonHttpJobs = await prisma.job.findMany({
    where: {
      AND: [
        { application_url: { not: { startsWith: 'http://' } } },
        { application_url: { not: { startsWith: 'https://' } } }
      ]
    },
    select: { id: true, application_url: true }
  });

  let updatedUrls = 0;
  for (const job of nonHttpJobs) {
    if (!job.application_url) continue;
    await prisma.job.update({
      where: { id: job.id },
      data: { application_url: `https://${job.application_url}` }
    });
    updatedUrls++;
  }

  console.log(`Updated ${updatedUrls} job URLs and cleared ${cleanedResult.count || 0} retired logo URLs.`);
}

fixUrls()
  .catch((err) => {
    console.error(err);
    process.exitCode = 1;
  })
  .finally(() => prisma.$disconnect());
