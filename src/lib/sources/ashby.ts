import { ashbyCompensation } from '../compensation';
import { JobSourceAdapter, NormalizedJob, SourceContext, AdapterResult } from './types';
import { createCombinedSignal } from '../ingestion/shared';
import { inferMappedLocation, inferRemoteStatus } from './locationMapper';
import { enrichNormalizedJob } from '../ingestion/enrichJob';
import { normalizeAshbyApplyUrl } from '../companyScanner';
import { getErrorMessage } from '@/lib/errorMessage';

const ASHBY_COMPANIES = [
  { name: 'Linear', slug: 'linear', website: 'linear.app' },
  { name: 'Perplexity', slug: 'perplexity', website: 'perplexity.ai' },
  { name: 'Ramp', slug: 'ramp', website: 'ramp.com' },
  { name: 'Supabase', slug: 'supabase', website: 'supabase.com' },
  { name: 'Replit', slug: 'replit', website: 'replit.com' },
  { name: 'ElevenLabs', slug: 'elevenlabs', website: 'elevenlabs.io' },
  { name: 'PostHog', slug: 'posthog', website: 'posthog.com' },
  { name: 'Vanta', slug: 'vanta', website: 'vanta.com' },
  { name: 'Modal', slug: 'modal', website: 'modal.com' }
];

export const AshbyAdapter: JobSourceAdapter = {
  name: 'Ashby',
  baseUrl: 'https://api.ashbyhq.com/posting-api/job-board',

  async fetchAndNormalize(context: SourceContext): Promise<AdapterResult> {
    const warnings: string[] = [];
    const jobs: NormalizedJob[] = [];
    const missed = new Set<string>();

    const batchSize = 5;
    for (let i = 0; i < ASHBY_COMPANIES.length; i += batchSize) {
      if (context.signal?.aborted) break;
      const batch = ASHBY_COMPANIES.slice(i, i + batchSize);

      const results = await Promise.allSettled(
        batch.map(async (company) => {
          const localWarnings: string[] = [];
          const localJobs: NormalizedJob[] = [];
          const { signal, cleanup } = createCombinedSignal(context.signal, 15000);
          try {
            const response = await fetch(
              `${this.baseUrl}/${encodeURIComponent(company.slug)}?includeCompensation=true`,
              { headers: { Accept: 'application/json' }, signal }
            );
            cleanup();

            if (!response.ok) {
              missed.add(company.name);
              localWarnings.push(`Ashby: ${company.name} responded ${response.status} - skipping`);
              return { jobs: localJobs, warnings: localWarnings };
            }

            const data = await response.json();
            const rawJobs = Array.isArray(data?.jobs) ? data.jobs : [];

            for (const rawJob of rawJobs) {
              if (rawJob?.isListed === false) continue;
              const boardUrl = `https://jobs.ashbyhq.com/${company.slug}`;
              const applicationUrl = normalizeAshbyApplyUrl(rawJob, boardUrl);
              const locationName = rawJob.location || (rawJob.isRemote ? 'Remote' : 'Not specified');
              const description = rawJob.descriptionPlain || rawJob.descriptionHtml || '';
              const { country, countryCode, city } = inferMappedLocation(locationName, null, description);
              const remoteStatus = inferRemoteStatus(locationName, rawJob.workplaceType, Boolean(rawJob.isRemote));

              const sourceJobId = String(rawJob.id || `${company.slug}_${rawJob.title}`);

              localJobs.push(
                enrichNormalizedJob({
                  sourceId: context.sourceId,
                  sourceName: this.name,
                  sourceJobId,
                  jobTitle: rawJob.title || 'Open Role',
                  companyName: company.name,
                  companyLogoUrl: null,
                  companyWebsite: company.website,
                  country,
                  countryCode,
                  city,
                  location: locationName,
                  locationOriginal: locationName,
                  remoteStatus,
                  ...ashbyCompensation(rawJob.compensation),
                  experienceRequired: 'Experience Required',
                  educationRequired: 'Degree Preferred',
                  skills: [],
                  jobType: rawJob.employmentType === 'Intern' ? 'internship' : 'full-time',
                  jobDescription: description,
                  sourceUrl: applicationUrl,
                  applicationUrl,
                  postedDate: rawJob.publishedAt ? new Date(rawJob.publishedAt) : context.fetchedAt,
                  lastChecked: context.fetchedAt,
                  lastSeenAt: context.fetchedAt,
                  language: 'en',
                  visaSponsorship: false,
                  isStartup: true,
                  isExpired: false
                })
              );
            }
          } catch (e) {
            cleanup();
            if (context.signal?.aborted) throw e;
            missed.add(company.name);
            localWarnings.push(`Ashby: Failed ${company.name}: ${getErrorMessage(e) || e}`);
          }
          return { jobs: localJobs, warnings: localWarnings };
        })
      );

      for (const r of results) {
        if (r.status === 'fulfilled') {
          jobs.push(...r.value.jobs);
          warnings.push(...r.value.warnings);
        }
      }
    }

    return { jobs, warnings, missedCompanies: [...missed] };
  }
};
