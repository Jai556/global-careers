import { JobSourceAdapter, NormalizedJob, SourceContext, AdapterResult } from './types';

// Top companies using Lever ATS - all free, no API key needed
const LEVER_COMPANIES = [
  { name: 'Netflix', slug: 'netflix' },
  { name: 'Atlassian', slug: 'atlassian' },
  { name: 'GitHub', slug: 'github' },
  { name: 'Vercel', slug: 'vercel' },
  { name: 'Linear', slug: 'linear' },
  { name: 'Retool', slug: 'retool' },
  { name: 'Mercury', slug: 'mercury' },
  { name: 'Weights & Biases', slug: 'wandb' },
  { name: 'Coda', slug: 'coda' },
  { name: 'Benchling', slug: 'benchling' },
  { name: 'Faire', slug: 'faire' },
  { name: 'Amplitude', slug: 'amplitude' },
  { name: 'Contentful', slug: 'contentful' },
  { name: 'Webflow', slug: 'webflow' },
  { name: 'Miro', slug: 'miro' },
  { name: 'Descript', slug: 'descript' },
  { name: 'Loom', slug: 'loom' },
  { name: 'Superhuman', slug: 'superhuman' },
  { name: 'Temporal', slug: 'temporal' },
  { name: 'Navan', slug: 'navan' },
];

function inferLocation(locationStr: string): { country: string; countryCode: string; city: string } {
  if (!locationStr) return { country: 'Worldwide', countryCode: 'GLOBAL', city: 'Remote' };
  const l = locationStr.toLowerCase();

  if (l.includes('india') || l.includes('bangalore') || l.includes('bengaluru') || l.includes('mumbai') || l.includes('delhi') || l.includes('hyderabad') || l.includes('pune')) {
    return { country: 'India', countryCode: 'IN', city: locationStr };
  }
  if (l.includes('san francisco') || l.includes('new york') || l.includes('seattle') || l.includes('united states') || l.includes('los angeles') || l.includes('austin') || l.includes(', ca') || l.includes(', ny')) {
    return { country: 'United States', countryCode: 'US', city: locationStr };
  }
  if (l.includes('london') || l.includes('united kingdom') || l.includes('uk')) {
    return { country: 'United Kingdom', countryCode: 'GB', city: locationStr };
  }
  if (l.includes('berlin') || l.includes('germany') || l.includes('munich')) {
    return { country: 'Germany', countryCode: 'DE', city: locationStr };
  }
  if (l.includes('canada') || l.includes('toronto') || l.includes('vancouver')) {
    return { country: 'Canada', countryCode: 'CA', city: locationStr };
  }
  if (l.includes('remote')) {
    return { country: 'Worldwide', countryCode: 'GLOBAL', city: 'Remote' };
  }

  return { country: locationStr, countryCode: 'UN', city: locationStr };
}

export const LeverAdapter: JobSourceAdapter = {
  name: 'Lever',
  baseUrl: 'https://api.lever.co/v0/postings',

  async fetchAndNormalize(context: SourceContext): Promise<AdapterResult> {
    const warnings: string[] = [];
    const jobs: NormalizedJob[] = [];

    for (const company of LEVER_COMPANIES) {
      try {
        const controller = new AbortController();
        const timeoutId = setTimeout(() => controller.abort(), 15000);

        const response = await fetch(
          `${this.baseUrl}/${company.slug}?mode=json`,
          { signal: controller.signal }
        );
        clearTimeout(timeoutId);

        if (!response.ok) {
          warnings.push(`Lever: ${company.name} responded ${response.status} - skipping`);
          continue;
        }

        const rawJobs = await response.json();

        if (!Array.isArray(rawJobs)) {
          warnings.push(`Lever: ${company.name} returned non-array response`);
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

            const normalized: NormalizedJob = {
              sourceId: context.sourceId,
              sourceName: this.name,
              sourceJobId: rawJob.id,

              jobTitle: rawJob.text || 'Unknown Role',
              companyName: company.name,
              companyLogoUrl: `https://logo.clearbit.com/${company.slug}.com`,
              companyWebsite: null,

              country,
              countryCode,
              city,
              location: locationStr,
              locationOriginal: locationStr,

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
            };

            jobs.push(normalized);
          } catch (e: any) {
            warnings.push(`Lever: Error parsing job ${rawJob.id} for ${company.name}: ${e.message}`);
          }
        }

        await new Promise(r => setTimeout(r, 200));

      } catch (e: any) {
        warnings.push(`Lever: Failed to fetch ${company.name}: ${e.message}`);
      }
    }

    return { jobs, warnings };
  }
};
