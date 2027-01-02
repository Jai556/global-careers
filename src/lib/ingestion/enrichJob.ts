import type { NormalizedJob } from '../sources/types';
import { decodeSourceMarkupToText } from '../jobDisplay';
import { companyName, jobTypeKey, readExperience, sourceLevel } from '../jobFacts';
import { jobSkills } from '../skills';
import { payFromText } from './listedPay';

const NEGATIVE_VISA_REGEX =
  /\b(no visa sponsorship|unable to sponsor|cannot sponsor|will not sponsor|does not sponsor|not offer(?:ing)? (?:visa )?sponsorship|without (?:visa )?sponsorship|must be legally authorized to work|work authorization without sponsorship|u\.?s\.?\s*citizens? only|citizenship required|security clearance required)\b/i;

const POSITIVE_VISA_REGEX =
  /\b(visa sponsorship|sponsor(?:s|ing)? (?:work )?visas?|relocation (?:assistance|package|support|bonus|provided)|work permit(?: sponsorship)?|eu blue card|skilled worker visa|h-?1b sponsorship|visa support|international relocation)\b/i;

const INLINE_TAGS = /<\/?(?:span|a|b|strong|em|i|u|s|font|sup|sub|code|mark|small)\b[^>]*>/gi;
const MAX_DESCRIPTION_LENGTH = 6000;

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
    // Formatting inside a word must not leave a space behind ("M<b>easur</b>e").
    .replace(INLINE_TAGS, '')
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

/** Shortens a long description at the end of a line, so it never stops in the middle of a word. */
function limitDescription(text: string): string {
  if (text.length <= MAX_DESCRIPTION_LENGTH) return text;
  const end = Math.max(text.lastIndexOf('\n', MAX_DESCRIPTION_LENGTH), text.lastIndexOf('. ', MAX_DESCRIPTION_LENGTH) + 1);
  // Cutting at a fixed length can split an emoji in half, which the database refuses to store.
  return text
    .slice(0, end > MAX_DESCRIPTION_LENGTH * 0.7 ? end : MAX_DESCRIPTION_LENGTH)
    .toWellFormed()
    .replace(/\uFFFD$/, '');
}

/**
 * Prepares a job for saving: reads pay, experience, skills and type from the whole listing,
 * then keeps the description as plain text with its headings and bullet points.
 */
export function enrichNormalizedJob(job: NormalizedJob): NormalizedJob {
  if (job.isEnriched) return job;
  const text = decodeSourceMarkupToText((job.jobDescription || '').replace(/\0/g, ''));
  const isIntern = jobTypeKey(job.jobTitle) === 'internship';
  return {
    ...job,
    ...(job.salaryDisclosed ? {} : payFromText(text, job.countryCode)),
    companyName: companyName(job.companyName),
    jobDescription: limitDescription(text),
    visaSponsorship: detectVisaSponsorship(job.jobTitle, text, Boolean(job.visaSponsorship)),
    experienceRequired: readExperience(job.jobTitle, text, sourceLevel(job.jobType)),
    skills: jobSkills(job.skills, job.jobTitle, text),
    jobType: isIntern ? 'internship' : jobTypeKey(job.jobType),
    isEnriched: true
  };
}
