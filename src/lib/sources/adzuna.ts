import { JobSourceAdapter, NormalizedJob, SourceContext, AdapterResult } from './types';
import { createCombinedSignal } from '../ingestion/shared';

// Adzuna covers India, US, UK, Germany, Australia, Canada, France, etc.
// Sign up FREE at: https://developer.adzuna.com/
// Set env vars: ADZUNA_APP_ID and ADZUNA_APP_KEY

const ADZUNA_COUNTRIES = [
  { code: 'in', country: 'India', countryCode: 'IN' },
  { code: 'us', country: 'United States', countryCode: 'US' },
  { code: 'gb', country: 'United Kingdom', countryCode: 'GB' },
  { code: 'de', country: 'Germany', countryCode: 'DE' },
  { code: 'au', country: 'Australia', countryCode: 'AU' },
  { code: 'ca', country: 'Canada', countryCode: 'CA' },
  { code: 'fr', country: 'France', countryCode: 'FR' },
  { code: 'sg', country: 'Singapore', countryCode: 'SG' },
];

export const AdzunaAdapter: JobSourceAdapter = {
  name: 'Adzuna',
  baseUrl: 'https://api.adzuna.com/v1/api/jobs',

  async fetchAndNormalize(context: SourceContext): Promise<AdapterResult> {
    const warnings: string[] = [];
    const jobs: NormalizedJob[] = [];

    const appId = process.env.ADZUNA_APP_ID;
    const appKey = process.env.ADZUNA_APP_KEY;

    if (!appId || !appKey) {
      warnings.push('Adzuna: ADZUNA_APP_ID or ADZUNA_APP_KEY not set. Skipping.');
      return { jobs, warnings };
    }

    for (const region of ADZUNA_COUNTRIES) {
      if (context.signal?.aborted) break;
      const { signal, cleanup } = createCombinedSignal(context.signal, 15000);
      try {
        // Fetch top 50 tech jobs per country
        const url = `${this.baseUrl}/${region.code}/search/1?app_id=${appId}&app_key=${appKey}&results_per_page=50&what=software+engineer&content-type=application/json`;
        const response = await fetch(url, { signal });
        cleanup();

        if (!response.ok) {
          warnings.push(`Adzuna: ${region.country} responded ${response.status}`);
          continue;
        }

        const data = await response.json();
        const rawJobs = data.results || [];

        for (const rawJob of rawJobs) {
          try {
            const salaryMin = rawJob.salary_min ? Math.round(rawJob.salary_min) : null;
            const salaryMax = rawJob.salary_max ? Math.round(rawJob.salary_max) : null;
            const salaryDisclosed = !!(salaryMin || salaryMax);

            const normalized: NormalizedJob = {
              sourceId: context.sourceId,
              sourceName: this.name,
              sourceJobId: String(rawJob.id),

              jobTitle: rawJob.title || 'Unknown Role',
              companyName: rawJob.company?.display_name || 'Unknown Company',
              companyLogoUrl: null,
              companyWebsite: null,

              country: region.country,
              countryCode: region.countryCode,
              city: rawJob.location?.display_name || region.country,
              location: rawJob.location?.display_name || region.country,
              locationOriginal: rawJob.location?.display_name || null,

              remoteStatus: 'on-site', // Adzuna doesn't always flag remote clearly
              
              salaryDisclosed,
              salaryTextOriginal: salaryDisclosed ? `${salaryMin} - ${salaryMax}` : null,
              salaryMin,
              salaryMax,
              salaryCurrency: region.code === 'in' ? 'INR' : region.code === 'gb' ? 'GBP' : region.code === 'au' ? 'AUD' : 'USD',
              salaryPeriod: 'annual',

              experienceRequired: 'Experience Required',
              educationRequired: 'Degree Preferred',
              skills: rawJob.category?.tag ? [rawJob.category.tag] : [],
              jobType: rawJob.contract_type || 'full-time',
              jobDescription: rawJob.description || '',

              sourceUrl: rawJob.redirect_url,
              applicationUrl: rawJob.redirect_url, // CPC link - Adzuna sends users to their page

              postedDate: rawJob.created ? new Date(rawJob.created) : context.fetchedAt,
              lastChecked: context.fetchedAt,
              lastSeenAt: context.fetchedAt,

              language: 'en',
              visaSponsorship: false,
              isStartup: false,
              isExpired: false,
            };

            jobs.push(normalized);
          } catch (e: any) {
            warnings.push(`Adzuna: Error parsing job ${rawJob.id}: ${e.message}`);
          }
        }

        await new Promise(r => setTimeout(r, 300));

      } catch (e: any) {
        cleanup();
        if (context.signal?.aborted) throw e;
        warnings.push(`Adzuna: Failed to fetch ${region.country}: ${e.message}`);
      }
    }

    return { jobs, warnings };
  }
};
