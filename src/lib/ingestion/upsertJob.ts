import type { Prisma } from '@prisma/client';
import { prisma } from '../prisma';
import { compensationPeriod } from '../compensation';
import { NormalizedJob } from '../sources/types';
import { convertToINR, ForexRatesSnapshot } from './forex';
import { enrichNormalizedJob } from './enrichJob';

export async function upsertJob(
  rawJobData: NormalizedJob,
  preloadedRates?: ForexRatesSnapshot,
  options: { db?: Prisma.TransactionClient; watchedBoardId?: string; alertPending?: boolean } = {}
) {
  const jobData = enrichNormalizedJob(rawJobData);

  if (!jobData.sourceId || !jobData.sourceJobId) {
    throw new Error('Cannot upsert job without sourceId and sourceJobId');
  }

  // Calculate normalized INR compensation
  const currency = jobData.salaryCurrency || 'USD';
  const [inrMinRes, inrMaxRes] = await Promise.all([
    convertToINR(jobData.salaryMin, currency, preloadedRates),
    convertToINR(jobData.salaryMax, currency, preloadedRates)
  ]);

  const salaryInrMin = inrMinRes.inrAmount;
  const salaryInrMax = inrMaxRes.inrAmount;
  const rateDate = inrMaxRes.rateDate || inrMinRes.rateDate || new Date().toISOString();

  // Ensure deterministic Prisma ID creation for the global ID
  const jobId = `${jobData.sourceName.substring(0, 3).toLowerCase()}_${jobData.sourceJobId}`;

  return (options.db ?? prisma).job.upsert({
    select: {
      id: true,
      job_id: true,
      sourceId: true,
      sourceJobId: true
    },
    where: {
      sourceId_sourceJobId: {
        sourceId: jobData.sourceId,
        sourceJobId: jobData.sourceJobId
      }
    },
    update: {
      watchedBoardId: options.watchedBoardId,
      job_title: jobData.jobTitle,
      company_name: jobData.companyName,
      company_logo_url: jobData.companyLogoUrl,
      company_website: jobData.companyWebsite,
      
      country: jobData.country,
      country_code: jobData.countryCode,
      city: jobData.city,
      location: jobData.location,
      locationTextOriginal: jobData.locationOriginal,
      
      remote_status: jobData.remoteStatus,
      
      salary_disclosed: jobData.salaryDisclosed,
      salary_min: jobData.salaryMin,
      salary_max: jobData.salaryMax,
      salary_currency: currency,
      salary_period: compensationPeriod(jobData.salaryPeriod) ?? 'not_disclosed',
      salary_inr_min: salaryInrMin,
      salary_inr_max: salaryInrMax,
      salaryTextOriginal: jobData.salaryTextOriginal,
      exchange_rate_date: rateDate,
      
      experience_required: jobData.experienceRequired,
      education_required: jobData.educationRequired,
      skills: jobData.skills,
      job_type: jobData.jobType,
      job_description: jobData.jobDescription,
      
      source_name: jobData.sourceName,
      application_url: jobData.applicationUrl,
      language: jobData.language,
      visa_sponsorship: jobData.visaSponsorship,
      is_startup: jobData.isStartup,
      
      last_checked: jobData.lastChecked,
      lastSeenAt: jobData.lastSeenAt,
      is_expired: false // if we see it, it's not expired
    },
    create: {
      watchedBoardId: options.watchedBoardId,
      alertPending: options.alertPending,
      job_id: jobId,
      sourceId: jobData.sourceId,
      sourceJobId: String(jobData.sourceJobId),
      
      job_title: jobData.jobTitle,
      company_name: jobData.companyName,
      company_logo_url: jobData.companyLogoUrl,
      company_website: jobData.companyWebsite,
      is_startup: jobData.isStartup,
      
      country: jobData.country,
      country_code: jobData.countryCode,
      city: jobData.city,
      location: jobData.location,
      locationTextOriginal: jobData.locationOriginal,
      
      remote_status: jobData.remoteStatus,
      
      salary_disclosed: jobData.salaryDisclosed,
      salary_min: jobData.salaryMin,
      salary_max: jobData.salaryMax,
      salary_currency: currency,
      salary_period: compensationPeriod(jobData.salaryPeriod) ?? 'not_disclosed',
      salary_inr_min: salaryInrMin,
      salary_inr_max: salaryInrMax,
      salaryTextOriginal: jobData.salaryTextOriginal,
      exchange_rate_date: rateDate,
      
      experience_required: jobData.experienceRequired,
      education_required: jobData.educationRequired,
      skills: jobData.skills,
      job_type: jobData.jobType,
      job_description: jobData.jobDescription,
      
      source_name: jobData.sourceName,
      application_url: jobData.applicationUrl,
      
      posted_date: jobData.postedDate,
      last_checked: jobData.lastChecked,
      lastSeenAt: jobData.lastSeenAt,
      
      language: jobData.language,
      visa_sponsorship: jobData.visaSponsorship,
      is_expired: false,
    }
  });
}
