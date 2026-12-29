import { JobSourceAdapter, NormalizedJob, SourceContext, AdapterResult } from './types';
import { createCombinedSignal } from '../ingestion/shared';
import { inferRemoteStatus } from './locationMapper';
import { isPlausibleAnnualCompensation } from '@/lib/compensation';
import { enrichNormalizedJob } from '../ingestion/enrichJob';
import { getErrorMessage } from '@/lib/errorMessage';

// Adzuna covers India, US, UK, Germany, Netherlands, Australia, Canada, France, Singapore
const ADZUNA_COUNTRIES = [
  { code: 'in', country: 'India', countryCode: 'IN', currency: 'INR' },
  { code: 'us', country: 'United States', countryCode: 'US', currency: 'USD' },
  { code: 'gb', country: 'United Kingdom', countryCode: 'GB', currency: 'GBP' },
  { code: 'de', country: 'Germany', countryCode: 'DE', currency: 'EUR' },
  { code: 'nl', country: 'Netherlands', countryCode: 'NL', currency: 'EUR' },
  { code: 'au', country: 'Australia', countryCode: 'AU', currency: 'AUD' },
  { code: 'ca', country: 'Canada', countryCode: 'CA', currency: 'CAD' },
  { code: 'fr', country: 'France', countryCode: 'FR', currency: 'EUR' },
  { code: 'sg', country: 'Singapore', countryCode: 'SG', currency: 'SGD' },
];

export const AdzunaAdapter: JobSourceAdapter = {
  name: 'Adzuna',
  baseUrl: 'https://api.adzuna.com/v1/api/jobs',
  syncStrategy: 'rolling',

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

            const locName = rawJob.location?.display_name || region.country;
            const normalized: NormalizedJob = enrichNormalizedJob({
              sourceId: context.sourceId,
              sourceName: this.name,
              sourceJobId: String(rawJob.id),

              jobTitle: rawJob.title || 'Unknown Role',
              companyName: rawJob.company?.display_name || 'Unknown Company',
              companyLogoUrl: null,
              companyWebsite: null,

              country: region.country,
              countryCode: region.countryCode,
              city: locName,
              location: locName,
              locationOriginal: rawJob.location?.display_name || null,

              remoteStatus: inferRemoteStatus(`${rawJob.title || ''} ${locName} ${rawJob.description || ''}`),
              
              salaryDisclosed,
              salaryTextOriginal: salaryDisclosed ? `${salaryMin} - ${salaryMax} ${region.currency}` : null,
              salaryMin,
              salaryMax,
              salaryCurrency: region.currency,
              salaryPeriod:
                salaryDisclosed && isPlausibleAnnualCompensation(salaryMax ?? salaryMin ?? 0, region.currency)
                  ? 'annual'
                  : 'not_disclosed',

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
            });

            jobs.push(normalized);
          } catch (e) {
            warnings.push(`Adzuna: Error parsing job ${rawJob.id}: ${getErrorMessage(e)}`);
          }
        }

        await new Promise(r => setTimeout(r, 300));

      } catch (e) {
        cleanup();
        if (context.signal?.aborted) throw e;
        warnings.push(`Adzuna: Failed to fetch ${region.country}: ${getErrorMessage(e)}`);
      }
    }

    return { jobs, warnings };
  }
};
