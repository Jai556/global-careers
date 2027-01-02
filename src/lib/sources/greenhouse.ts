import { JobSourceAdapter, NormalizedJob, SourceContext, AdapterResult } from './types';
import { createCombinedSignal } from '../ingestion/shared';
import { inferMappedLocation, inferRemoteStatus } from './locationMapper';
import { enrichNormalizedJob } from '../ingestion/enrichJob';
import { greenhousePay } from '../ingestion/listedPay';
import { getErrorMessage } from '@/lib/errorMessage';
import type { GreenhouseBoardJob } from '@/lib/companyScanner';

// VERIFIED working Greenhouse board tokens (tested live 2026-08-14)
const GREENHOUSE_COMPANIES = [
  { name: 'Airbnb', boardToken: 'airbnb', website: 'airbnb.com' },
  { name: 'Stripe', boardToken: 'stripe', website: 'stripe.com' },
  { name: 'Figma', boardToken: 'figma', website: 'figma.com' },
  { name: 'Databricks', boardToken: 'databricks', website: 'databricks.com' },
  { name: 'Coinbase', boardToken: 'coinbase', website: 'coinbase.com' },
  { name: 'MongoDB', boardToken: 'mongodb', website: 'mongodb.com' },
  { name: 'Cloudflare', boardToken: 'cloudflare', website: 'cloudflare.com' },
  { name: 'Reddit', boardToken: 'reddit', website: 'reddit.com' },
  { name: 'Lyft', boardToken: 'lyft', website: 'lyft.com' },
  { name: 'Twilio', boardToken: 'twilio', website: 'twilio.com' },
  { name: 'Robinhood', boardToken: 'robinhood', website: 'robinhood.com' },
  { name: 'Pinterest', boardToken: 'pinterest', website: 'pinterest.com' },
  { name: 'Discord', boardToken: 'discord', website: 'discord.com' },
  { name: 'Duolingo', boardToken: 'duolingo', website: 'duolingo.com' },
  { name: 'Brex', boardToken: 'brex', website: 'brex.com' },
  { name: 'Scale AI', boardToken: 'scaleai', website: 'scale.com' },
  { name: 'Airtable', boardToken: 'airtable', website: 'airtable.com' },
  { name: 'Asana', boardToken: 'asana', website: 'asana.com' },
  { name: 'Intercom', boardToken: 'intercom', website: 'intercom.com' },
  { name: 'Dropbox', boardToken: 'dropbox', website: 'dropbox.com' },
];

export const GreenhouseAdapter: JobSourceAdapter = {
  name: 'Greenhouse',
  baseUrl: 'https://boards-api.greenhouse.io/v1/boards',

  async fetchAndNormalize(context: SourceContext): Promise<AdapterResult> {
    const warnings: string[] = [];
    const jobs: NormalizedJob[] = [];
    const missed = new Set<string>();

    const batchSize = 5;
    for (let i = 0; i < GREENHOUSE_COMPANIES.length; i += batchSize) {
      if (context.signal?.aborted) break;
      const batch = GREENHOUSE_COMPANIES.slice(i, i + batchSize);
      const batchResults = await Promise.allSettled(
        batch.map(async (company) => {
          const localWarnings: string[] = [];
          const localJobs: NormalizedJob[] = [];
          const { signal, cleanup } = createCombinedSignal(context.signal, 15000);
          try {
            const response = await fetch(
              `${this.baseUrl}/${company.boardToken}/jobs?content=true&pay_transparency=true`,
              { signal }
            );
            cleanup();

            if (!response.ok) {
              missed.add(company.name);
              localWarnings.push(`Greenhouse: ${company.name} responded ${response.status} - skipping`);
              return { jobs: localJobs, warnings: localWarnings };
            }

            const data: { jobs?: GreenhouseBoardJob[] } = await response.json();
            const rawJobs = data.jobs || [];

            for (const rawJob of rawJobs) {
              try {
                const locationName = rawJob.location?.name || 'Not specified';
                const { country, countryCode, city } = inferMappedLocation(
                  locationName,
                  null,
                  rawJob.content || ''
                );

                const workplaceType = rawJob.metadata?.find(m => m.name === 'Workplace Type')?.value || '';
                const remoteStatus = inferRemoteStatus(locationName, workplaceType);

                const applicationUrl = rawJob.absolute_url;

                localJobs.push(
                  enrichNormalizedJob({
                    sourceId: context.sourceId,
                    sourceName: this.name,
                    sourceJobId: String(rawJob.id),
                    jobTitle: rawJob.title || 'Unknown Role',
                    companyName: company.name,
                    companyLogoUrl: null,
                    companyWebsite: company.website,
                    country,
                    countryCode,
                    city,
                    location: locationName,
                    locationOriginal: locationName,
                    remoteStatus,
                    salaryDisclosed: false,
                    salaryTextOriginal: null,
                    salaryMin: null,
                    salaryMax: null,
                    salaryCurrency: null,
                    salaryPeriod: 'not_disclosed',
                    ...greenhousePay(rawJob.pay_input_ranges, countryCode),
                    experienceRequired: 'Experience Required',
                    educationRequired: 'Degree Preferred',
                    skills: [],
                    jobType: rawJob.metadata?.find(m => /^(?:employment|time|job) type$/i.test(m.name))?.value || '',
                    jobDescription: rawJob.content || '',
                    sourceUrl: applicationUrl,
                    applicationUrl,
                    postedDate: rawJob.first_published ? new Date(rawJob.first_published) : context.fetchedAt,
                    lastChecked: context.fetchedAt,
                    lastSeenAt: context.fetchedAt,
                    language: rawJob.language || 'en',
                    visaSponsorship: false,
                    isStartup: ['Figma', 'Databricks', 'Discord', 'Brex', 'Scale AI', 'Airtable', 'Linear'].includes(company.name),
                    isExpired: false,
                  })
                );
              } catch (e) {
                missed.add(company.name);
                localWarnings.push(`Greenhouse: Error parsing job ${rawJob.id} for ${company.name}: ${getErrorMessage(e)}`);
              }
            }
          } catch (e) {
            cleanup();
            if (context.signal?.aborted) throw e;
            missed.add(company.name);
            localWarnings.push(`Greenhouse: Failed to fetch ${company.name}: ${getErrorMessage(e)}`);
          }
          return { jobs: localJobs, warnings: localWarnings };
        })
      );

      for (const outcome of batchResults) {
        if (outcome.status === 'fulfilled') {
          jobs.push(...outcome.value.jobs);
          warnings.push(...outcome.value.warnings);
        }
      }

      if (i + batchSize < GREENHOUSE_COMPANIES.length) {
        await new Promise(r => setTimeout(r, 150));
      }
    }

    return { jobs, warnings, missedCompanies: [...missed] };
  }
};
