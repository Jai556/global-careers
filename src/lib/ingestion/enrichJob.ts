import type { NormalizedJob } from '../sources/types';

const NEGATIVE_VISA_REGEX =
  /\b(no visa sponsorship|unable to sponsor|cannot sponsor|will not sponsor|does not sponsor|not offer(?:ing)? (?:visa )?sponsorship|without (?:visa )?sponsorship|must be legally authorized to work|work authorization without sponsorship|u\.?s\.?\s*citizens? only|citizenship required|security clearance required)\b/i;

const POSITIVE_VISA_REGEX =
  /\b(visa sponsorship|sponsor(?:s|ing)? (?:work )?visas?|relocation (?:assistance|package|support|bonus|provided)|work permit(?: sponsorship)?|eu blue card|skilled worker visa|h-?1b sponsorship|visa support|international relocation)\b/i;

const SKILL_CATALOG = [
  'Python', 'JavaScript', 'TypeScript', 'React', 'Next.js', 'Node.js', 'Angular', 'Vue',
  'Express', 'FastAPI', 'Django', 'Flask', 'Spring Boot', 'Java', 'Go', 'Rust',
  'C++', 'C#', '.NET', 'Ruby', 'Kotlin', 'Swift', 'Flutter', 'React Native',
  'PostgreSQL', 'MySQL', 'SQL', 'MongoDB', 'Redis', 'Kafka', 'Docker', 'Kubernetes',
  'Terraform', 'AWS', 'GCP', 'Azure', 'Linux', 'GraphQL', 'Microservices',
  'Machine Learning', 'PyTorch', 'TensorFlow', 'NLP', 'LLM', 'Spark', 'Airflow',
  'Tailwind', 'Figma', 'Playwright', 'Selenium'
];

export function stripHtml(input?: string | null): string {
  if (!input) return '';
  return input
    .replace(/&lt;/gi, '<')
    .replace(/&gt;/gi, '>')
    .replace(/&quot;/gi, '"')
    .replace(/&#39;/gi, "'")
    .replace(/&apos;/gi, "'")
    .replace(/&amp;/gi, '&')
    .replace(/&nbsp;/gi, ' ')
    .replace(/<[^>]+>/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

/**
 * Determines whether a job genuinely offers visa sponsorship or relocation support,
 * explicitly rejecting listings containing non-sponsorship clauses.
 */
export function detectVisaSponsorship(
  title: string,
  description: string,
  explicitFlag = false
): boolean {
  const plain = `${title} ${stripHtml(description)}`;
  if (NEGATIVE_VISA_REGEX.test(plain)) {
    return false;
  }
  if (explicitFlag) {
    return true;
  }
  return POSITIVE_VISA_REGEX.test(plain);
}

/**
 * Normalizes experience requirement text so Graduate / Fresher and Intern filters match cleanly.
 */
export function inferExperienceRequirement(
  title: string,
  description: string,
  existing?: string | null
): string {
  const cleanTitle = title.toLowerCase();
  const cleanDesc = stripHtml(description).slice(0, 3000).toLowerCase();
  const combined = `${cleanTitle} ${cleanDesc}`;

  if (/\b(intern|internship|co-op|summer analyst)\b/i.test(cleanTitle)) {
    return '0 years (Intern / Co-Op)';
  }

  if (
    /\b(graduate|new grad|campus|fresher|university grad|early career|entry[- ]level|junior)\b/i.test(cleanTitle) ||
    /\b(0\s*(?:-|to)\s*1\s*years?|0\s*years|recent graduates?|new graduate)\b/i.test(combined)
  ) {
    return '0 years (Graduate / Fresher)';
  }

  if (/\b(0\s*(?:-|to)\s*2\s*years?|1\+?\s*years?)\b/i.test(combined)) {
    return '0-2 years (Entry-Level)';
  }

  const yearsMatch = combined.match(/\b(\d{1,2})\s*(?:\+|(?:-|to)\s*(\d{1,2}))?\s*(?:years?|yrs?)\s+(?:of\s+)?(?:experience|relevant|software|engineering|industry)/i);
  if (yearsMatch) {
    const min = Number(yearsMatch[1]);
    const max = yearsMatch[2] ? Number(yearsMatch[2]) : null;
    if (Number.isFinite(min) && min <= 20) {
      if (min === 0) return max && max <= 1 ? '0 years (Graduate / Fresher)' : '0-2 years (Entry-Level)';
      if (max && max > min && max <= 25) return `${min}-${max} years`;
      return `${min}+ years`;
    }
  }

  if (/\b(staff|principal|senior|lead|architect|manager|director)\b/i.test(cleanTitle)) {
    return '5+ years (Senior)';
  }

  if (existing && existing.trim() && existing !== 'Experience Required') {
    return existing.trim();
  }
  return 'Experience Required';
}

/**
 * Extracts normalized technology tags from job title and description, preserving existing tags.
 */
export function extractNormalizedSkills(
  title: string,
  description: string,
  existingSkills: string[] = []
): string[] {
  const plain = `${title} ${stripHtml(description).slice(0, 4000)}`.toLowerCase();
  const seen = new Set<string>();
  const result: string[] = [];

  for (const s of existingSkills) {
    const clean = (s || '').trim();
    if (clean && !seen.has(clean.toLowerCase())) {
      seen.add(clean.toLowerCase());
      result.push(clean);
    }
  }

  for (const skill of SKILL_CATALOG) {
    if (seen.has(skill.toLowerCase())) continue;
    const escaped = skill.toLowerCase().replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    const rx = new RegExp(`(?:^|[^a-z0-9])${escaped}(?=$|[^a-z0-9])`, 'i');
    if (rx.test(plain)) {
      seen.add(skill.toLowerCase());
      result.push(skill);
    }
    if (result.length >= 12) break;
  }

  return result;
}

/**
 * Enriches any NormalizedJob uniformly before persistence:
 * normalizes visa sponsorship, experience requirement, skills, and description formatting.
 */
export function enrichNormalizedJob(job: NormalizedJob): NormalizedJob {
  // Cutting at a fixed length can split an emoji in half, which the database refuses to store.
  const boundedDescription = (job.jobDescription || '')
    .replace(/\0/g, '')
    .slice(0, 6000)
    .toWellFormed()
    .replace(/\uFFFD$/, '');
  const visaSponsorship = detectVisaSponsorship(
    job.jobTitle,
    boundedDescription,
    Boolean(job.visaSponsorship)
  );
  const experienceRequired = inferExperienceRequirement(
    job.jobTitle,
    boundedDescription,
    job.experienceRequired
  );
  const skills = extractNormalizedSkills(
    job.jobTitle,
    boundedDescription,
    job.skills || []
  );

  return {
    ...job,
    jobDescription: boundedDescription,
    visaSponsorship,
    experienceRequired,
    skills
  };
}
