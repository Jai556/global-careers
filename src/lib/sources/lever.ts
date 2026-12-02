import { JobSourceAdapter, NormalizedJob, SourceContext, AdapterResult } from './types';
import { createCombinedSignal } from '../ingestion/shared';

// VERIFIED working Lever slugs (tested live 2026-08-14)
const LEVER_COMPANIES = [
  { name: 'LinkedIn', slug: 'linkedin', website: 'linkedin.com' },
  { name: 'Meesho', slug: 'meesho', website: 'meesho.com' },
  { name: 'Paytm', slug: 'paytm', website: 'paytm.com' },
  { name: 'Anchorage Digital', slug: 'anchorage', website: 'anchorage.com' },
  { name: 'Anyscale', slug: 'anyscale', website: 'anyscale.com' },
];

function inferLocation(locationStr: string): { country: string; countryCode: string; city: string } {
  if (!locationStr) return { country: 'Worldwide', countryCode: 'GLOBAL', city: 'Remote' };
  const l = locationStr.toLowerCase();
  if (l.includes('india') || l.includes('bangalore') || l.includes('bengaluru') || l.includes('mumbai') || l.includes('delhi') || l.includes('hyderabad') || l.includes('pune') || l.includes('chennai') || l.includes('noida') || l.includes('gurgaon')) return { country: 'India', countryCode: 'IN', city: locationStr };
  if (l.includes('san francisco') || l.includes('new york') || l.includes('seattle') || l.includes('united states') || l.includes('los angeles') || l.includes('austin') || l.includes(', ca') || l.includes(', ny') || l.includes(', wa') || l.includes('mountain view') || l.includes('palo alto')) return { country: 'United States', countryCode: 'US', city: locationStr };
  if (l.includes('london') || l.includes('united kingdom') || l.includes('uk') || l.includes('manchester') || l.includes('edinburgh')) return { country: 'United Kingdom', countryCode: 'GB', city: locationStr };
  if (l.includes('berlin') || l.includes('germany') || l.includes('munich') || l.includes('hamburg') || l.includes('frankfurt')) return { country: 'Germany', countryCode: 'DE', city: locationStr };
  if (l.includes('canada') || l.includes('toronto') || l.includes('vancouver') || l.includes('montreal')) return { country: 'Canada', countryCode: 'CA', city: locationStr };
  if (l.includes('singapore')) return { country: 'Singapore', countryCode: 'SG', city: locationStr };
  if (l.includes('remote')) return { country: 'Worldwide', countryCode: 'GLOBAL', city: 'Remote' };
  return { country: locationStr, countryCode: 'UN', city: locationStr };
}

export const LeverAdapter: JobSourceAdapter = {
  name: 'Lever',
  baseUrl: 'https://api.lever.co/v0/postings',

  async fetchAndNormalize(context: SourceContext): Promise<AdapterResult> {
    const warnings: string[] = [];
    const jobs: NormalizedJob[] = [];

    for (const company of LEVER_COMPANIES) {
      if (context.signal?.aborted) break;
      const { signal, cleanup } = createCombinedSignal(context.signal, 15000);
      try {
        const response = await fetch(`${this.baseUrl}/${company.slug}?mode=json`, { signal });
        cleanup();

        if (!response.ok) {
          warnings.push(`Lever: ${company.name} (${company.slug}) responded ${response.status}`);
          continue;
        }

        const rawJobs = await response.json();

        if (!Array.isArray(rawJobs)) {
          warnings.push(`Lever: ${company.name} returned non-array`);
          continue;
        }

        for (const rawJob of rawJobs) {
          try {
            const locationStr = rawJob.categories?.location || rawJob.categories?.allLocations?.[0] || 'Not specified';
            const { country, countryCode, city } = inferLocation(locationStr);
            const commitment = (rawJob.categories?.commitment || '').toLowerCase();
            const remoteStatus: 'remote' | 'hybrid' | 'on-site' =
              locationStr.toLowerCase().includes('remote') || commitment.includes('remote') ? 'remote' :
              commitment.includes('hybrid') ? 'hybrid' : 'on-site';
            const applicationUrl = rawJob.hostedUrl || rawJob.applyUrl;

            jobs.push({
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
              salaryDisclosed: false,
              salaryTextOriginal: null,
              salaryMin: null, salaryMax: null, salaryCurrency: null,
              salaryPeriod: 'not_disclosed',
              experienceRequired: 'Experience Required',
              educationRequired: 'Degree Preferred',
              skills: [],
              jobType: commitment || 'full-time',
              jobDescription: rawJob.descriptionPlain || rawJob.description || '',
              sourceUrl: applicationUrl,
              applicationUrl,
              postedDate: rawJob.createdAt ? new Date(rawJob.createdAt) : context.fetchedAt,
              lastChecked: context.fetchedAt,
              lastSeenAt: context.fetchedAt,
              language: 'en',
              visaSponsorship: false,
              isStartup: false,
              isExpired: false,
            });
          } catch (e: any) {
            warnings.push(`Lever: parse error job ${rawJob.id} for ${company.name}: ${e.message}`);
          }
        }

        await new Promise(r => setTimeout(r, 200));
      } catch (e: any) {
        cleanup();
        if (context.signal?.aborted) throw e;
        warnings.push(`Lever: Failed ${company.name}: ${e.message}`);
      }
    }

    return { jobs, warnings };
  }
};
