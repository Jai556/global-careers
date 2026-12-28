import { JobSourceAdapter, NormalizedJob, SourceContext, AdapterResult } from './types';
import { getErrorMessage } from '@/lib/errorMessage';

export const RemotiveAdapter: JobSourceAdapter = {
  name: 'Remotive',
  baseUrl: 'https://remotive.com/api/remote-jobs',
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
        throw new Error(`Remotive API responded with status: ${response.status}`);
      }

      const data = await response.json();
      
      if (!data.jobs || !Array.isArray(data.jobs)) {
        throw new Error('Invalid format from Remotive API: missing jobs array');
      }

      const skillsToLookFor = ['Python', 'JavaScript', 'React', 'AWS', 'Docker', 'SQL', 'Node', 'TypeScript', 'Java', 'Go', 'Ruby', 'PHP', 'Kubernetes', 'Vue', 'Angular', 'C++'];

      for (const rawJob of data.jobs) {
        try {
          const extractedSkills: string[] = [];
          const desc = (rawJob.description || '').toLowerCase();
          
          skillsToLookFor.forEach(skill => {
            if (desc.includes(skill.toLowerCase())) {
              extractedSkills.push(skill);
            }
          });

          const salaryText = rawJob.salary || null;
          let isDisclosed = false;
          if (salaryText && salaryText !== '' && salaryText.toLowerCase() !== 'competitive') {
            isDisclosed = true;
          }

          const locationTextOriginal = rawJob.candidate_required_location || 'Not specified';
          let countryCode = 'UN';
          let country = locationTextOriginal;
          
          if (locationTextOriginal.toLowerCase() === 'worldwide') {
            countryCode = 'GLOBAL';
            country = 'Worldwide';
          }

          const normalized: NormalizedJob = {
            sourceId: context.sourceId,
            sourceName: this.name,
            sourceJobId: String(rawJob.id), // Remotive provides a stable ID
            
            jobTitle: rawJob.title || 'Unknown Title',
            companyName: rawJob.company_name || 'Unknown Company',
            companyLogoUrl: rawJob.company_logo || null,
            companyWebsite: null,
            
            country,
            countryCode,
            city: 'Remote',
            location: locationTextOriginal,
            locationOriginal: locationTextOriginal,
            
            remoteStatus: 'remote', // Strictly remote
            
            salaryDisclosed: isDisclosed,
            salaryTextOriginal: salaryText,
            salaryMin: null, // Hard to parse from raw text securely without NLP
            salaryMax: null,
            salaryCurrency: null,
            salaryPeriod: 'not_disclosed',
            
            experienceRequired: 'Experience Required',
            educationRequired: 'Degree Preferred',
            skills: extractedSkills,
            jobType: rawJob.job_type || 'full-time',
            jobDescription: rawJob.description || '',
            
            sourceUrl: rawJob.url, // Attribution required by Remotive
            applicationUrl: rawJob.url, 
            
            postedDate: rawJob.publication_date ? new Date(rawJob.publication_date) : context.fetchedAt,
            lastChecked: context.fetchedAt,
            lastSeenAt: context.fetchedAt,
            
            language: 'English',
            visaSponsorship: false,
            isStartup: false,
            isExpired: false
          };

          jobs.push(normalized);
        } catch (jobErr) {
          warnings.push(`Remotive parsing error for job ${rawJob.id || 'unknown'}: ${getErrorMessage(jobErr)}`);
        }
      }

    } catch (err) {
      warnings.push(`Remotive fetch error: ${getErrorMessage(err)}`);
      throw err; // Re-throw to allow sync engine to mark fetch as completely failed
    }

    return { jobs, warnings };
  }
};
