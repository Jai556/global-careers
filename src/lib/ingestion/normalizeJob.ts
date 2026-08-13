import { Job } from '../../types/job';

// Normalizes a raw Remotive job object into our Job schema structure safely
export function normalizeRemotiveJob(rawJob: any, sourceId: string): Omit<Job, 'id' | 'job_id' | 'posted_date' | 'last_checked' | 'lastSeenAt'> & { posted_date: Date; last_checked: Date; lastSeenAt: Date } {
  // Extract reasonably clear skills
  const skillsToLookFor = ['Python', 'JavaScript', 'React', 'AWS', 'Docker', 'SQL', 'Node', 'TypeScript', 'Java', 'Go', 'Ruby', 'PHP', 'Kubernetes', 'Vue', 'Angular', 'C++'];
  const extractedSkills: string[] = [];
  const desc = rawJob.description?.toLowerCase() || '';
  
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

  const locationText = rawJob.candidate_required_location || 'Not specified';
  let countryCode = 'UN';
  let country = locationText;
  
  if (locationText.toLowerCase() === 'worldwide') {
    countryCode = 'GLOBAL';
    country = 'Worldwide';
  }

  return {
    sourceId,
    sourceJobId: String(rawJob.id),
    job_title: rawJob.title,
    company_name: rawJob.company_name,
    company_logo_url: rawJob.company_logo || null,
    company_website: null,
    is_startup: false, // Default to false unless known
    
    country,
    country_code: countryCode,
    city: 'Remote',
    location: locationText,
    locationTextOriginal: locationText,
    
    remote_status: 'remote', // Remotive is strictly remote
    
    salary_disclosed: isDisclosed,
    salaryTextOriginal: salaryText,
    
    experience_required: 'Experience Required', // Cannot accurately infer from standard API
    education_required: 'Degree Preferred',
    skills: extractedSkills,
    job_type: rawJob.job_type || 'full-time',
    job_description: rawJob.description || '',
    
    source_name: 'Remotive',
    application_url: rawJob.url,
    
    posted_date: new Date(rawJob.publication_date),
    last_checked: new Date(),
    lastSeenAt: new Date(),
    
    language: 'English',
    visa_sponsorship: false,
    is_expired: false,
  };
}
