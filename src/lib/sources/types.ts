export type NormalizedJob = {
  sourceId: string;
  sourceName: string;
  sourceJobId: string;
  
  jobTitle: string;
  companyName: string;
  companyLogoUrl?: string | null;
  companyWebsite?: string | null;
  
  country: string;
  countryCode: string;
  city: string;
  location: string;
  locationOriginal?: string | null;
  
  remoteStatus: 'remote' | 'hybrid' | 'on-site';
  
  salaryDisclosed: boolean;
  salaryMin?: number | null;
  salaryMax?: number | null;
  salaryCurrency?: string | null;
  salaryPeriod?: 'annual' | 'monthly' | 'hourly' | 'not_disclosed';
  salaryTextOriginal?: string | null;
  
  experienceRequired: string;
  educationRequired: string;
  skills: string[];
  jobType: string;
  jobDescription: string;
  
  sourceUrl: string;
  applicationUrl: string;
  
  postedDate: Date;
  lastChecked: Date;
  lastSeenAt: Date;
  
  language: string;
  visaSponsorship: boolean;
  isStartup: boolean;
  isExpired: boolean;
  /** Set once the listing has been read in full, so a shortened copy is never read again. */
  isEnriched?: boolean;
};

export type AdapterResult = {
  jobs: NormalizedJob[];
  warnings: string[];
  /**
   * Companies whose listings could not be read in full. Boards that set this let the sync
   * clean up every other company; without it, any warning pauses clean-up for the source.
   */
  missedCompanies?: string[];
};

export type SourceContext = {
  signal?: AbortSignal;
  fetchedAt: Date;
  sourceId: string;
};

export interface JobSourceAdapter {
  name: string;
  baseUrl: string;
  /** Snapshot boards return every open job; rolling aggregators return only the latest window. */
  syncStrategy?: 'snapshot' | 'rolling';
  fetchAndNormalize(context: SourceContext): Promise<AdapterResult>;
}
