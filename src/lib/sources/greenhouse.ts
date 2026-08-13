import { JobSourceAdapter, NormalizedJob, SourceContext, AdapterResult } from './types';
import { generateDeterministicId } from '../ingestion/shared';

// Top companies using Greenhouse ATS - all free, no API key needed
// Format: { name, boardToken } - boardToken = the slug in boards.greenhouse.io/{boardToken}
const GREENHOUSE_COMPANIES = [
  { name: 'Airbnb', boardToken: 'airbnb' },
  { name: 'Stripe', boardToken: 'stripe' },
  { name: 'Figma', boardToken: 'figma' },
  { name: 'Notion', boardToken: 'notion' },
  { name: 'Canva', boardToken: 'canva' },
  { name: 'Shopify', boardToken: 'shopify' },
  { name: 'Dropbox', boardToken: 'dropbox' },
  { name: 'Twilio', boardToken: 'twilio' },
  { name: 'Coinbase', boardToken: 'coinbase' },
  { name: 'Robinhood', boardToken: 'robinhood' },
  { name: 'DoorDash', boardToken: 'doordash' },
  { name: 'Lyft', boardToken: 'lyft' },
  { name: 'Reddit', boardToken: 'reddit' },
  { name: 'Pinterest', boardToken: 'pinterest' },
  { name: 'Snap', boardToken: 'snap' },
  { name: 'Discord', boardToken: 'discord' },
  { name: 'Duolingo', boardToken: 'duolingo' },
  { name: 'Brex', boardToken: 'brex' },
  { name: 'Plaid', boardToken: 'plaid' },
  { name: 'Scale AI', boardToken: 'scaleai' },
  { name: 'Grammarly', boardToken: 'grammarly' },
  { name: 'Airtable', boardToken: 'airtable' },
  { name: 'Asana', boardToken: 'asana' },
  { name: 'Zendesk', boardToken: 'zendesk' },
  { name: 'HubSpot', boardToken: 'hubspot' },
  { name: 'Intercom', boardToken: 'intercom' },
  { name: 'Cloudflare', boardToken: 'cloudflare' },
  { name: 'Hashicorp', boardToken: 'hashicorp' },
  { name: 'MongoDB', boardToken: 'mongodb' },
  { name: 'Confluent', boardToken: 'confluent' },
  { name: 'DataStax', boardToken: 'datastax' },
  { name: 'Databricks', boardToken: 'databricks' },
  { name: 'Snowflake', boardToken: 'snowflakecomputing' },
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

    for (const company of GREENHOUSE_COMPANIES) {
      try {
        const controller = new AbortController();
        const timeoutId = setTimeout(() => controller.abort(), 15000);

        const response = await fetch(
          `${this.baseUrl}/${company.boardToken}/jobs`,
          { signal: controller.signal }
        );
        clearTimeout(timeoutId);

        if (!response.ok) {
          warnings.push(`Greenhouse: ${company.name} responded ${response.status} - skipping`);
          continue;
        }

        const data = await response.json();
        const rawJobs = data.jobs || [];

        for (const rawJob of rawJobs) {
          try {
            const locationName = rawJob.location?.name || 'Not specified';
            const { country, countryCode, city } = inferLocation(locationName);

            // Detect remote from metadata if available
            const workplaceType = rawJob.metadata?.find((m: any) => m.name === 'Workplace Type')?.value || '';
            let remoteStatus: 'remote' | 'hybrid' | 'on-site' = 'on-site';
            if (workplaceType.toLowerCase().includes('remote') || locationName.toLowerCase().includes('remote')) {
              remoteStatus = 'remote';
            } else if (workplaceType.toLowerCase().includes('hybrid')) {
              remoteStatus = 'hybrid';
            }

            const applicationUrl = rawJob.absolute_url;

            const normalized: NormalizedJob = {
              sourceId: context.sourceId,
              sourceName: this.name,
              sourceJobId: String(rawJob.id),

              jobTitle: rawJob.title || 'Unknown Role',
              companyName: company.name,
              companyLogoUrl: `https://logo.clearbit.com/${company.boardToken}.com`,
              companyWebsite: null,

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
            };

            jobs.push(normalized);
          } catch (e: any) {
            warnings.push(`Greenhouse: Error parsing job ${rawJob.id} for ${company.name}: ${e.message}`);
          }
        }

        // Small delay to be respectful to the API
        await new Promise(r => setTimeout(r, 200));

      } catch (e: any) {
        warnings.push(`Greenhouse: Failed to fetch ${company.name}: ${e.message}`);
      }
    }

    return { jobs, warnings };
  }
};
