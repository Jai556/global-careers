import { prisma } from '../prisma';

export async function upsertJob(jobData: any) {
  if (!jobData.sourceId || !jobData.sourceJobId) {
    throw new Error('Cannot upsert job without sourceId and sourceJobId');
  }

  return await prisma.job.upsert({
    where: {
      sourceId_sourceJobId: {
        sourceId: jobData.sourceId,
        sourceJobId: jobData.sourceJobId
      }
    },
    update: {
      job_title: jobData.job_title,
      company_name: jobData.company_name,
      company_logo_url: jobData.company_logo_url,
      location: jobData.location,
      locationTextOriginal: jobData.locationTextOriginal,
      salaryTextOriginal: jobData.salaryTextOriginal,
      skills: jobData.skills,
      job_type: jobData.job_type,
      job_description: jobData.job_description,
      application_url: jobData.application_url,
      lastSeenAt: jobData.lastSeenAt,
      last_checked: jobData.last_checked,
      is_expired: false // if we see it, it's not expired
    },
    create: {
      job_id: `rmv_${jobData.sourceJobId}`,
      sourceId: jobData.sourceId,
      sourceJobId: jobData.sourceJobId,
      job_title: jobData.job_title,
      company_name: jobData.company_name,
      company_logo_url: jobData.company_logo_url,
      is_startup: jobData.is_startup,
      country: jobData.country,
      country_code: jobData.country_code,
      city: jobData.city,
      location: jobData.location,
      locationTextOriginal: jobData.locationTextOriginal,
      remote_status: jobData.remote_status,
      salary_disclosed: jobData.salary_disclosed,
      salaryTextOriginal: jobData.salaryTextOriginal,
      salary_currency: jobData.salary_currency || 'USD',
      salary_period: jobData.salary_period || 'annual',
      exchange_rate_date: new Date().toISOString(),
      experience_required: jobData.experience_required,
      education_required: jobData.education_required,
      skills: jobData.skills,
      job_type: jobData.job_type,
      job_description: jobData.job_description,
      source_name: jobData.source_name,
      application_url: jobData.application_url,
      posted_date: jobData.posted_date,
      last_checked: jobData.last_checked,
      lastSeenAt: jobData.lastSeenAt,
      language: jobData.language,
      visa_sponsorship: jobData.visa_sponsorship,
      is_expired: false,
    }
  });
}
