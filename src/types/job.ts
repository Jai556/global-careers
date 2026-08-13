export type RemoteStatus = "remote" | "hybrid" | "on-site";
export type JobType = "full-time" | "part-time" | "contract" | "internship";
export type SalaryPeriod = "annual" | "monthly" | "hourly" | "not_disclosed";

export interface Job {
  job_id: string;
  job_title: string;
  company_name: string;
  company_logo_url?: string;
  company_website?: string;
  
  country: string;
  country_code: string;
  city: string;
  state_or_region?: string;
  location: string;
  
  remote_status: RemoteStatus;
  
  salary_disclosed: boolean;
  salary_min?: number;
  salary_max?: number;
  salary_currency?: string;
  salary_period: SalaryPeriod;
  salary_inr_min?: number;
  salary_inr_max?: number;
  exchange_rate_date?: string;

  experience_required: string;
  education_required: string;
  skills: string[];
  job_type: JobType;
  job_description: string;
  
  source_name: string;
  source_job_id?: string;
  source_url?: string;
  application_url: string;
  application_type?: string;

  posted_date: string;
  closing_date?: string;
  last_checked: string;
  
  language: string;
  visa_sponsorship: boolean;
  work_authorization?: string;
  
  is_expired: boolean;
  duplicate_group_id?: string;
}
