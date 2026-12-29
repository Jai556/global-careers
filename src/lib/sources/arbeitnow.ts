import { JobSourceAdapter, NormalizedJob, SourceContext, AdapterResult } from './types';
import { generateDeterministicId } from '../ingestion/shared';
import { inferMappedLocation, inferRemoteStatus } from './locationMapper';
import { enrichNormalizedJob, stripHtml } from '../ingestion/enrichJob';
import { getErrorMessage } from '@/lib/errorMessage';

export const ArbeitnowAdapter: JobSourceAdapter = {
  name: 'Arbeitnow',
  baseUrl: 'https://www.arbeitnow.com/api/job-board-api',
  syncStrategy: 'rolling',

  async fetchAndNormalize(context: SourceContext): Promise<AdapterResult> {
    const warnings: string[] = [];
    const jobs: NormalizedJob[] = [];

    try {
      const controller = new AbortController();
      let timeoutId: NodeJS.Timeout | undefined;
      
      const signal = context.signal || controller.signal;
      
      if (!context.signal) {
         timeoutId = setTimeout(() => controller.abort(), 30000); // 30s timeout
      }

      const response = await fetch(this.baseUrl, { signal });
      if (timeoutId) clearTimeout(timeoutId);

      if (!response.ok) {
        throw new Error(`Arbeitnow API responded with status: ${response.status}`);
      }

      const data = await response.json();
      
      if (!data.data || !Array.isArray(data.data)) {
        throw new Error('Invalid format from Arbeitnow API: missing data array');
      }

      for (const rawJob of data.data) {
        try {
          const title = rawJob.title || 'Unknown Title';
          const company = rawJob.company_name || 'Unknown Company';
          const applicationUrl = rawJob.url;
          
          // Use slug as the stable ID if available, otherwise generate hash
          const sourceJobId = rawJob.slug || generateDeterministicId(this.name, company, title, applicationUrl);
          
          const isRemote = rawJob.remote === true;
          const locationOriginal = rawJob.location || 'Not specified';
          const cleanDescription = stripHtml(rawJob.description || '').slice(0, 6000);
          const { country, countryCode, city } = inferMappedLocation(locationOriginal, null, rawJob.description || '');
          const jobTypeStr = Array.isArray(rawJob.job_types) ? rawJob.job_types.join(', ') : 'full-time';
          const remoteStatus = inferRemoteStatus(locationOriginal, jobTypeStr, isRemote);

          const normalized: NormalizedJob = enrichNormalizedJob({
            sourceId: context.sourceId,
            sourceName: this.name,
            sourceJobId: String(sourceJobId),
            
            jobTitle: title,
            companyName: company,
            companyLogoUrl: null, // API doesn't provide it
            companyWebsite: null,
            
            country,
            countryCode,
            city,
            location: locationOriginal,
            locationOriginal: locationOriginal,
            
            remoteStatus,
            
            salaryDisclosed: false,
            salaryTextOriginal: null,
            salaryMin: null,
            salaryMax: null,
            salaryCurrency: null,
            salaryPeriod: 'not_disclosed',
            
            experienceRequired: 'Experience Required',
            educationRequired: 'Degree Preferred',
            skills: Array.isArray(rawJob.tags) ? rawJob.tags : [],
            jobType: jobTypeStr,
            jobDescription: cleanDescription,
            
            sourceUrl: applicationUrl, // Attribution required
            applicationUrl: applicationUrl, 
            
            // Arbeitnow uses unix timestamp for created_at
            postedDate: rawJob.created_at ? new Date(rawJob.created_at * 1000) : context.fetchedAt,
            lastChecked: context.fetchedAt,
            lastSeenAt: context.fetchedAt,
            
            language: 'English',
            visaSponsorship: rawJob.visa_sponsorship === true,
            isStartup: false,
            isExpired: false
          });

          jobs.push(normalized);
        } catch (jobErr) {
          warnings.push(`Arbeitnow parsing error for job ${rawJob.slug || 'unknown'}: ${getErrorMessage(jobErr)}`);
        }
      }

    } catch (err) {
      warnings.push(`Arbeitnow fetch error: ${getErrorMessage(err)}`);
      throw err; // Re-throw to allow sync engine to mark fetch as completely failed
    }

    return { jobs, warnings };
  }
};
