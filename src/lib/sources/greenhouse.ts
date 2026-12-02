import { JobSourceAdapter, NormalizedJob, SourceContext, AdapterResult } from './types';
import { createCombinedSignal } from '../ingestion/shared';
import { generateDeterministicId } from '../ingestion/shared';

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

function inferLocation(locationName: string): { country: string; countryCode: string; city: string } {
  if (!locationName) return { country: 'Worldwide', countryCode: 'GLOBAL', city: 'Remote' };
  
  const l = locationName.toLowerCase();
  
  if (l.includes('india') || l.includes('bangalore') || l.includes('bengaluru') || l.includes('mumbai') || l.includes('delhi') || l.includes('hyderabad') || l.includes('pune') || l.includes('chennai')) {
    return { country: 'India', countryCode: 'IN', city: locationName };
  }
  if (l.includes('united states') || l.includes('usa') || l.includes('new york') || l.includes('san francisco') || l.includes('los angeles') || l.includes('seattle') || l.includes('chicago') || l.includes('austin') || l.includes(', ca') || l.includes(', ny') || l.includes(', wa') || l.includes(', tx')) {
    return { country: 'United States', countryCode: 'US', city: locationName };
  }
  if (l.includes('united kingdom') || l.includes('london') || l.includes('manchester') || l.includes('uk')) {
    return { country: 'United Kingdom', countryCode: 'GB', city: locationName };
  }
  if (l.includes('germany') || l.includes('berlin') || l.includes('munich')) {
    return { country: 'Germany', countryCode: 'DE', city: locationName };
  }
  if (l.includes('france') || l.includes('paris')) {
    return { country: 'France', countryCode: 'FR', city: locationName };
  }
  if (l.includes('canada') || l.includes('toronto') || l.includes('vancouver')) {
    return { country: 'Canada', countryCode: 'CA', city: locationName };
  }
  if (l.includes('australia') || l.includes('sydney') || l.includes('melbourne')) {
    return { country: 'Australia', countryCode: 'AU', city: locationName };
  }
  if (l.includes('singapore')) {
    return { country: 'Singapore', countryCode: 'SG', city: locationName };
  }
  if (l.includes('japan') || l.includes('tokyo')) {
    return { country: 'Japan', countryCode: 'JP', city: locationName };
  }
  if (l.includes('netherlands') || l.includes('amsterdam')) {
    return { country: 'Netherlands', countryCode: 'NL', city: locationName };
  }
  if (l.includes('remote')) {
    return { country: 'Worldwide', countryCode: 'GLOBAL', city: 'Remote' };
  }
  
  return { country: locationName, countryCode: 'UN', city: locationName };
}

export const GreenhouseAdapter: JobSourceAdapter = {
  name: 'Greenhouse',
  baseUrl: 'https://boards-api.greenhouse.io/v1/boards',

  async fetchAndNormalize(context: SourceContext): Promise<AdapterResult> {
    const warnings: string[] = [];
    const jobs: NormalizedJob[] = [];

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
              `${this.baseUrl}/${company.boardToken}/jobs`,
              { signal }
            );
            cleanup();

            if (!response.ok) {
              localWarnings.push(`Greenhouse: ${company.name} responded ${response.status} - skipping`);
              return { jobs: localJobs, warnings: localWarnings };
            }

            const data = await response.json();
            const rawJobs = data.jobs || [];

            for (const rawJob of rawJobs) {
              try {
                const locationName = rawJob.location?.name || 'Not specified';
                const { country, countryCode, city } = inferLocation(locationName);

                const workplaceType = rawJob.metadata?.find((m: any) => m.name === 'Workplace Type')?.value || '';
                let remoteStatus: 'remote' | 'hybrid' | 'on-site' = 'on-site';
                if (workplaceType.toLowerCase().includes('remote') || locationName.toLowerCase().includes('remote')) {
                  remoteStatus = 'remote';
                } else if (workplaceType.toLowerCase().includes('hybrid')) {
                  remoteStatus = 'hybrid';
                }

                const applicationUrl = rawJob.absolute_url;

                localJobs.push({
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
                  experienceRequired: 'Experience Required',
                  educationRequired: 'Degree Preferred',
                  skills: [],
                  jobType: 'full-time',
                  jobDescription: '',
                  sourceUrl: applicationUrl,
                  applicationUrl,
                  postedDate: rawJob.first_published ? new Date(rawJob.first_published) : context.fetchedAt,
                  lastChecked: context.fetchedAt,
                  lastSeenAt: context.fetchedAt,
                  language: rawJob.language || 'en',
                  visaSponsorship: false,
                  isStartup: false,
                  isExpired: false,
                });
              } catch (e: any) {
                localWarnings.push(`Greenhouse: Error parsing job ${rawJob.id} for ${company.name}: ${e.message}`);
              }
            }
          } catch (e: any) {
            cleanup();
            if (context.signal?.aborted) throw e;
            localWarnings.push(`Greenhouse: Failed to fetch ${company.name}: ${e.message}`);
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

    return { jobs, warnings };
  }
};
