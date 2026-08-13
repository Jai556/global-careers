export type RemoteStatus = "remote" | "hybrid" | "on-site";
export type JobType = "full-time" | "part-time" | "contract" | "internship";
export type SalaryPeriod = "annual" | "monthly" | "hourly" | "not_disclosed";

export interface Job {
  job_id: string;
  sourceId?: string | null;
  sourceJobId?: string | null;
  
  job_title: string;
  company_name: string;
  company_logo_url?: string | null;
  company_website?: string | null;
  is_startup?: boolean | null;
  
  country: string;
  country_code: string;
  city: string;
  state_or_region?: string | null;
  location: string;
  locationTextOriginal?: string | null;
  
  remote_status: string;
  
  salary_disclosed: boolean;
  salary_min?: number | null;
  salary_max?: number | null;
  salary_currency?: string | null;
  salary_period?: string | null;
  salary_inr_min?: number | null;
  salary_inr_max?: number | null;
  salaryTextOriginal?: string | null;
  exchange_rate_date?: string | null;

  experience_required: string;
  education_required: string;
  skills: string[];
  job_type: string;
  job_description: string;
  
  source_name: string;
  source_job_id?: string;
  source_url?: string;
  application_url: string;
  application_type?: string;

  posted_date: string;
  closing_date?: string;
  last_checked: string;
  lastSeenAt?: string | null;
  
  language: string;
  visa_sponsorship: boolean;
  work_authorization?: string;
  
  is_expired: boolean;
  duplicate_group_id?: string;
}
