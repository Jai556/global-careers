import { leverCompensation } from '../compensation';
import { JobSourceAdapter, NormalizedJob, SourceContext, AdapterResult } from './types';
import { createCombinedSignal } from '../ingestion/shared';
import { inferMappedLocation, inferRemoteStatus } from './locationMapper';
import { enrichNormalizedJob } from '../ingestion/enrichJob';
import { getErrorMessage } from '@/lib/errorMessage';

// VERIFIED working Lever slugs (tested live 2026-08-14)
const LEVER_COMPANIES = [
  { name: 'LinkedIn', slug: 'linkedin', website: 'linkedin.com', isStartup: false },
  { name: 'Meesho', slug: 'meesho', website: 'meesho.com', isStartup: true },
  { name: 'Paytm', slug: 'paytm', website: 'paytm.com', isStartup: false },
  { name: 'Anchorage Digital', slug: 'anchorage', website: 'anchorage.com', isStartup: true },
];

export const LeverAdapter: JobSourceAdapter = {
  name: 'Lever',
  baseUrl: 'https://api.lever.co/v0/postings',

  async fetchAndNormalize(context: SourceContext): Promise<AdapterResult> {
    const warnings: string[] = [];
    const jobs: NormalizedJob[] = [];
    const missed = new Set<string>();

    for (const company of LEVER_COMPANIES) {
      if (context.signal?.aborted) break;
      const { signal, cleanup } = createCombinedSignal(context.signal, 15000);
      try {
        const response = await fetch(`${this.baseUrl}/${company.slug}?mode=json`, { signal });
        cleanup();

        if (!response.ok) {
          missed.add(company.name);
          warnings.push(`Lever: ${company.name} (${company.slug}) responded ${response.status}`);
          continue;
        }

        const rawJobs = await response.json();

        if (!Array.isArray(rawJobs)) {
          missed.add(company.name);
          warnings.push(`Lever: ${company.name} returned non-array`);
          continue;
        }

        for (const rawJob of rawJobs) {
          try {
            const locationStr = rawJob.categories?.location || rawJob.categories?.allLocations?.[0] || 'Not specified';
            // Lever keeps requirements and duties in separate lists beside the introduction.
            const rawDescription = [
              rawJob.description || rawJob.descriptionPlain,
              ...(rawJob.lists || []).map((list: { text?: string; content?: string }) => `<h3>${list.text || ''}</h3><ul>${list.content || ''}</ul>`),
              rawJob.additional || rawJob.additionalPlain
            ].filter(Boolean).join('\n');
            const { country, countryCode, city } = inferMappedLocation(locationStr, null, rawDescription);
            const commitment = (rawJob.categories?.commitment || '').toLowerCase();
            const remoteStatus = inferRemoteStatus(locationStr, commitment);
            const applicationUrl = rawJob.hostedUrl || rawJob.applyUrl;

            jobs.push(
              enrichNormalizedJob({
                sourceId: context.sourceId,
                sourceName: this.name,
                sourceJobId: rawJob.id,
                jobTitle: rawJob.text || 'Unknown Role',
                companyName: company.name,
                companyLogoUrl: null,
                companyWebsite: company.website,
                country, countryCode, city,
                location: locationStr,
                locationOriginal: locationStr,
                remoteStatus,
                ...leverCompensation(rawJob.salaryRange),
                experienceRequired: 'Experience Required',
                educationRequired: 'Degree Preferred',
                skills: [],
                jobType: commitment,
                jobDescription: rawDescription,
                sourceUrl: applicationUrl,
                applicationUrl,
                postedDate: rawJob.createdAt ? new Date(rawJob.createdAt) : context.fetchedAt,
                lastChecked: context.fetchedAt,
                lastSeenAt: context.fetchedAt,
                language: 'en',
                visaSponsorship: false,
                isStartup: company.isStartup,
                isExpired: false,
              })
            );
          } catch (e) {
            missed.add(company.name);
            warnings.push(`Lever: parse error job ${rawJob.id} for ${company.name}: ${getErrorMessage(e)}`);
          }
        }

        await new Promise(r => setTimeout(r, 200));
      } catch (e) {
        cleanup();
        if (context.signal?.aborted) throw e;
        missed.add(company.name);
        warnings.push(`Lever: Failed ${company.name}: ${getErrorMessage(e)}`);
      }
    }

    return { jobs, warnings, missedCompanies: [...missed] };
  }
};
