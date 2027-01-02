import { approvedSkills } from '../skills';
import { GoogleGenAI } from '@google/genai';
import { inferExperienceLevelFromText, inferRolesFromResume, type ParsedResumeResult } from './parseResume';
import { getErrorMessage } from '@/lib/errorMessage';
import { COUNTRIES } from '@/data/countries';
import { COUNTRY_CITY_MAP } from '@/data/preferencesCatalog';
import { payMeetsThreshold } from '@/lib/compensation';
import {
  assessJobLocationTrust,
  formatLocationAndWorkMode,
  normalizeWorkModeValue
} from '@/lib/jobDisplay';
import { stripHtml } from '@/lib/ingestion/enrichJob';

export type ExperienceLevel = 'intern' | 'graduate' | 'entry' | 'mid' | 'senior';
export type WorkModePreference = 'remote' | 'onsite' | 'hybrid';
export type MatchingMode = 'preferences_only' | 'resume_and_preferences' | 'resume_only';

export interface BroadenOptions {
  ignoreLocation?: boolean;
  ignoreWorkMode?: boolean;
  ignoreSeniority?: boolean;
  ignoreRoles?: boolean;
}

export interface UserPreferenceCriteria {
  targetRoles: string[];
  preferredCities: string[];
  workModes: string[];
  experienceLevel: string;
  minSalary?: number | null;
  minStipend?: number | null;
  visaOnly?: boolean;
}

export interface ResumePreferenceRecommendation {
  targetRoles: string[];
  preferredCities: string[];
  workModes: Array<'remote' | 'onsite' | 'hybrid'>;
  experienceLevel: ExperienceLevel;
  detectedSkills: string[];
  summary: string;
  suitabilityAdvice: string;
  usedLlm: boolean;
}

export interface MatchedJobRecommendation {
  job_id: string;
  job_title: string;
  company_name: string;
  company_website: string | null;
  company_logo_url: string | null;
  location: string;
  country: string;
  remote_status: string;
  application_url: string;
  matchScore: number;
  matchedSkills: string[];
  fitReason: string;
  displayLocation: string;
  workModeLabel: string;
  workModeConflict: string | null;
  eligibilityRestriction: string | null;
  experienceRequired: string;
  fitTier: 'Strong Alignment' | 'Moderate Alignment' | 'Low Alignment';
  evidenceLevel: 'High Evidence' | 'Partial Evidence' | 'Limited Source Info';
  scoreLabel: string;
  matchedRequirements: string[];
  gaps: string[];
  unknowns: string[];
  matchesStrictFilters: boolean;
  rejectionReasons: string[];
}

export interface MatchableCandidateJob {
  job_id: string;
  job_title: string;
  company_name: string;
  company_website: string | null;
  company_logo_url: string | null;
  location: string;
  locationTextOriginal?: string | null;
  city?: string | null;
  country: string;
  remote_status: string;
  application_url: string;
  skills?: string[];
  job_description?: string | null;
  experience_required?: string | null;
  job_type?: string | null;
  visa_sponsorship?: boolean;
  salary_disclosed?: boolean;
  salary_min?: number | null;
  salary_max?: number | null;
  salary_currency?: string | null;
  salary_period?: string | null;
  salary_inr_min?: number | null;
  salary_inr_max?: number | null;
}

export interface NarrowedOutDiagnostics {
  totalScanned: number;
  strictMatchedCount: number;
  excludedByLocation: number;
  excludedByWorkMode: number;
  excludedBySeniority: number;
  excludedByRole: number;
  excludedByPayOrVisa: number;
}

const KNOWN_SKILLS_MATCH = [
  'python', 'javascript', 'typescript', 'react', 'next.js', 'node.js', 'angular', 'vue',
  'express', 'nestjs', 'fastapi', 'django', 'flask', 'spring boot', 'java', 'go', 'rust',
  'c++', 'c#', 'ruby', 'rails', 'php', 'swift', 'kotlin', 'flutter', 'react native',
  'postgresql', 'mysql', 'sql', 'mongodb', 'redis', 'kafka', 'docker', 'kubernetes',
  'terraform', 'aws', 'gcp', 'azure', 'linux', 'ci/cd', 'git', 'rest api', 'graphql',
  'microservices', 'machine learning', 'deep learning', 'pytorch', 'tensorflow', 'nlp',
  'llm', 'langchain', 'data science', 'pandas', 'numpy', 'spark', 'airflow', 'tailwind',
  'figma', 'playwright', 'selenium', 'jest', 'vitest'
];

const EXPERIENCE_TIER_RANK: Record<ExperienceLevel, number> = {
  intern: 0,
  graduate: 1,
  entry: 2,
  mid: 3,
  senior: 4
};

const CITY_ALIASES: Record<string, string[]> = {
  bengaluru: ['bengaluru', 'bangalore'],
  bangalore: ['bengaluru', 'bangalore'],
  gurugram: ['gurugram', 'gurgaon'],
  gurgaon: ['gurugram', 'gurgaon'],
  mumbai: ['mumbai', 'bombay'],
  chennai: ['chennai', 'madras'],
  kolkata: ['kolkata', 'calcutta'],
  'new delhi': ['new delhi', 'delhi'],
  delhi: ['new delhi', 'delhi'],
  munich: ['munich', 'münchen'],
  zurich: ['zurich', 'zürich']
};

const CITY_TO_COUNTRY = (() => {
  const map = new Map<string, string>();
  for (const group of COUNTRY_CITY_MAP) {
    for (const city of group.cities) {
      map.set(city.toLowerCase(), group.country);
      for (const alias of CITY_ALIASES[city.toLowerCase()] || []) {
        map.set(alias.toLowerCase(), group.country);
      }
    }
  }
  return map;
})();

const COUNTRY_NAME_MAP = (() => {
  const map = new Map<string, string>();
  for (const c of COUNTRIES) {
    map.set(c.name.toLowerCase(), c.name);
    map.set(c.code.toLowerCase(), c.name);
  }
  for (const group of COUNTRY_CITY_MAP) {
    map.set(group.country.toLowerCase(), group.country);
    for (const alias of group.aliases) {
      map.set(alias.toLowerCase(), group.country);
    }
  }
  map.set('usa', 'United States');
  map.set('uk', 'United Kingdom');
  return map;
})();

function escapeRegex(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

function containsWholeWord(textLower: string, term: string): boolean {
  if (!term.trim()) return false;
  const rx = new RegExp(`(?:^|[^a-z0-9])${escapeRegex(term.toLowerCase().trim())}(?=$|[^a-z0-9])`, 'i');
  return rx.test(textLower);
}

export function extractResumeKeywords(resumeText: string): string[] {
  const lower = (resumeText || '').toLowerCase();
  if (!lower) return [];
  return KNOWN_SKILLS_MATCH.filter(skill => containsWholeWord(lower, skill));
}

export function normalizeExperienceLevel(value?: string | null): ExperienceLevel {
  const v = (value || '').toLowerCase().trim();
  if (v === 'intern' || v === 'internship' || v === 'co-op') return 'intern';
  if (v === 'graduate' || v === 'fresher') return 'graduate';
  if (v === 'entry' || v === 'junior') return 'entry';
  if (v === 'mid' || v === 'mid-level') return 'mid';
  if (v === 'senior' || v === 'lead' || v === 'staff') return 'senior';
  return 'entry';
}

export interface JobSeniorityInfo {
  tier: ExperienceLevel | 'unknown';
  minYears: number | null;
  maxYears: number | null;
  label: string;
  isExplicit: boolean;
}

export function extractJobSeniority(job: {
  job_title?: string | null;
  experience_required?: string | null;
  job_type?: string | null;
  job_description?: string | null;
}): JobSeniorityInfo {
  const titleLower = (job.job_title || '').toLowerCase();
  const expText = (job.experience_required || '').trim();
  const expLower = expText.toLowerCase();
  const jobTypeLower = (job.job_type || '').toLowerCase();
  const descPlain = stripHtml(job.job_description || '').slice(0, 2200).toLowerCase();

  if (/\b(intern|internship|co-op|summer analyst)\b/i.test(titleLower) || /\b(intern|internship|co-op)\b/i.test(jobTypeLower) || /\bintern\b/i.test(expLower)) {
    return { tier: 'intern', minYears: 0, maxYears: 0, label: 'Intern / Co-Op', isExplicit: true };
  }

  // Parse explicit numeric year requirements (prioritize structured experience_required over generic prose)
  const expYearsMatch = expLower.match(/(\d{1,2})\s*(?:\+|(?:-|to)\s*(\d{1,2}))?\s*(?:years?|yrs?)/i);
  const descYearsMatch = descPlain.match(/\b(\d{1,2})\s*(?:\+|(?:-|to)\s*(\d{1,2}))?\s*(?:years?|yrs?)\s+(?:of\s+)?(?:experience|relevant|professional|software|ml|engineering|industry)/i);
  const yearsMatch = expYearsMatch || descYearsMatch;

  if (yearsMatch) {
    const min = Number(yearsMatch[1]);
    const max = yearsMatch[2] ? Number(yearsMatch[2]) : null;
    if (Number.isFinite(min) && min <= 25) {
      if (min === 0 && (max === null || max <= 1)) {
        return { tier: 'graduate', minYears: 0, maxYears: 1, label: expText || '0-1 years (Graduate)', isExplicit: true };
      }
      if (min <= 1 && max !== null && max <= 2) {
        return { tier: 'entry', minYears: min, maxYears: max, label: expText || `${min}-${max} years (Entry)`, isExplicit: true };
      }
      if (min >= 5 || (max !== null && max >= 6 && min >= 4)) {
        return { tier: 'senior', minYears: min, maxYears: max, label: expText && expText !== 'Experience Required' ? expText : `${min}+ years (Senior)`, isExplicit: true };
      }
      if (min >= 2) {
        return { tier: 'mid', minYears: min, maxYears: max, label: expText && expText !== 'Experience Required' ? expText : `${min}${max ? `-${max}` : '+'} years (Mid-Level)`, isExplicit: true };
      }
      return { tier: 'entry', minYears: min, maxYears: max, label: expText || `${min}+ years`, isExplicit: true };
    }
  }

  if (/\b(graduate|new grad|fresher|campus)\b/i.test(titleLower) || /\b(graduate|fresher)\b/i.test(expLower)) {
    return { tier: 'graduate', minYears: 0, maxYears: 1, label: expText || '0 years (Graduate)', isExplicit: true };
  }

  if (/\b(entry[- ]?level|junior)\b/i.test(titleLower) || /\b(entry|junior)\b/i.test(expLower)) {
    return { tier: 'entry', minYears: 0, maxYears: 2, label: expText || '0-2 years (Entry)', isExplicit: true };
  }

  if (/\b(staff|principal|senior|sr\.?|lead|architect|manager|director|vp|head of)\b/i.test(titleLower) || /\bsenior\b/i.test(expLower)) {
    return { tier: 'senior', minYears: 5, maxYears: null, label: expText && expText !== 'Experience Required' ? (/senior/i.test(expText) ? expText : `${expText} (Senior title)`) : 'Senior (5+ years expected)', isExplicit: true };
  }

  if (/\bmid[- ]?level\b/i.test(titleLower) || /\bmid\b/i.test(expLower)) {
    return { tier: 'mid', minYears: 2, maxYears: 5, label: expText || 'Mid-Level', isExplicit: true };
  }

  return {
    tier: 'unknown',
    minYears: null,
    maxYears: null,
    label: expText && expText !== 'Experience Required' ? expText : 'Experience unspecified in source',
    isExplicit: false
  };
}

export function extractCandidateResumeYears(resumeText: string): number | null {
  if (!resumeText.trim()) return null;
  const lower = resumeText.toLowerCase();
  let maxYears: number | null = null;
  for (const m of lower.matchAll(/(\d+(?:\.\d+)?)\+?\s*(?:years?|yrs?)\s+(?:of\s+)?(?:experience|exp)/g)) {
    const val = parseFloat(m[1]);
    if (Number.isFinite(val) && val < 40 && (maxYears === null || val > maxYears)) {
      maxYears = val;
    }
  }
  return maxYears;
}

function checkSeniorityFit(
  userLevel: ExperienceLevel,
  jobSeniority: JobSeniorityInfo
): {
  compatible: boolean;
  severeMismatch: boolean;
  points: number;
  maxPoints: number;
  matchedNote: string | null;
  gapNote: string | null;
  unknownNote: string | null;
} {
  if (jobSeniority.tier === 'unknown') {
    return {
      compatible: true,
      severeMismatch: false,
      points: 10,
      maxPoints: 25,
      matchedNote: null,
      gapNote: null,
      unknownNote: 'Required years / seniority not explicitly stated by source'
    };
  }

  const userRank = EXPERIENCE_TIER_RANK[userLevel];
  const jobRank = EXPERIENCE_TIER_RANK[jobSeniority.tier];
  const rankDiff = jobRank - userRank;

  if (userLevel === 'intern') {
    if (jobSeniority.tier === 'intern' || jobSeniority.tier === 'graduate') {
      return {
        compatible: true,
        severeMismatch: false,
        points: 25,
        maxPoints: 25,
        matchedNote: `Seniority fits ${userLevel} (${jobSeniority.label})`,
        gapNote: null,
        unknownNote: null
      };
    }
    if (jobSeniority.tier === 'entry' && (jobSeniority.minYears ?? 0) === 0) {
      return {
        compatible: true,
        severeMismatch: false,
        points: 18,
        maxPoints: 25,
        matchedNote: `Entry-level role (${jobSeniority.label}) open near Intern level`,
        gapNote: null,
        unknownNote: null
      };
    }
    return {
      compatible: false,
      severeMismatch: jobSeniority.tier === 'senior' || (jobSeniority.minYears ?? 0) >= 3,
      points: 0,
      maxPoints: 25,
      matchedNote: null,
      gapNote: `Seniority mismatch: Role requires ${jobSeniority.label}, while your profile targets Intern / Co-Op`,
      unknownNote: null
    };
  }

  if (userLevel === 'graduate') {
    if (jobSeniority.tier === 'intern' || jobSeniority.tier === 'graduate' || (jobSeniority.tier === 'entry' && (jobSeniority.minYears ?? 0) <= 1)) {
      return {
        compatible: true,
        severeMismatch: false,
        points: 25,
        maxPoints: 25,
        matchedNote: `Seniority matches Graduate preference (${jobSeniority.label})`,
        gapNote: null,
        unknownNote: null
      };
    }
    return {
      compatible: false,
      severeMismatch: jobSeniority.tier === 'senior' || (jobSeniority.minYears ?? 0) >= 3,
      points: 0,
      maxPoints: 25,
      matchedNote: null,
      gapNote: `Seniority mismatch: Role requires ${jobSeniority.label}, above Graduate (0-1 yr) preference`,
      unknownNote: null
    };
  }

  if (userLevel === 'entry') {
    if (jobRank <= EXPERIENCE_TIER_RANK.entry && (jobSeniority.minYears ?? 0) <= 2) {
      return {
        compatible: true,
        severeMismatch: false,
        points: 25,
        maxPoints: 25,
        matchedNote: `Seniority matches Entry-Level (${jobSeniority.label})`,
        gapNote: null,
        unknownNote: null
      };
    }
    return {
      compatible: false,
      severeMismatch: jobSeniority.tier === 'senior' || (jobSeniority.minYears ?? 0) >= 4,
      points: 0,
      maxPoints: 25,
      matchedNote: null,
      gapNote: `Seniority mismatch: Role requires ${jobSeniority.label}, above Entry-Level (0-2 yrs)`,
      unknownNote: null
    };
  }

  if (userLevel === 'mid') {
    if (jobSeniority.tier === 'intern') {
      return {
        compatible: false,
        severeMismatch: true,
        points: 4,
        maxPoints: 25,
        matchedNote: null,
        gapNote: 'Role is an Intern / Co-Op track, below Mid-Level preference',
        unknownNote: null
      };
    }
    if (jobSeniority.tier === 'senior' || (jobSeniority.minYears !== null && jobSeniority.minYears >= 6)) {
      return {
        compatible: false,
        severeMismatch: (jobSeniority.minYears ?? 5) >= 6,
        points: 6,
        maxPoints: 25,
        matchedNote: null,
        gapNote: `Seniority stretch: Role asks for ${jobSeniority.label} vs Mid-Level (2-5 yrs)`,
        unknownNote: null
      };
    }
    return {
      compatible: true,
      severeMismatch: false,
      points: 25,
      maxPoints: 25,
      matchedNote: `Experience range aligns with Mid-Level (${jobSeniority.label})`,
      gapNote: null,
      unknownNote: null
    };
  }

  // Senior preference
  if (jobSeniority.tier === 'intern') {
    return {
      compatible: false,
      severeMismatch: true,
      points: 0,
      maxPoints: 25,
      matchedNote: null,
      gapNote: 'Role is Intern / Co-Op, below Senior (5+ yrs) preference',
      unknownNote: null
    };
  }
  return {
    compatible: true,
    severeMismatch: false,
    points: rankDiff === 0 ? 25 : 20,
    maxPoints: 25,
    matchedNote: `Seniority aligns (${jobSeniority.label})`,
    gapNote: null,
    unknownNote: null
  };
}

function getCityAliases(cityName: string): string[] {
  const lower = cityName.toLowerCase().trim();
  return CITY_ALIASES[lower] || [lower];
}

function evaluateLocationAndWorkMode(
  job: MatchableCandidateJob,
  preferredCities: string[],
  userWorkModes: string[],
  ignoreLocation: boolean,
  ignoreWorkMode: boolean
) {
  const trust = assessJobLocationTrust(job);
  const modeDisplay = formatLocationAndWorkMode(job);
  const rawCombined = `${job.location || ''} ${job.locationTextOriginal || ''} ${job.city || ''} ${trust.displayLocation}`.toLowerCase();
  const jobCountryLower = (job.country || '').toLowerCase().trim();

  // Work mode verification
  const normalizedUserModes = Array.from(
    new Set(userWorkModes.map(m => normalizeWorkModeValue(m)))
  );
  let workModeMatched = true;
  let workModeNote: string | null = null;
  let workModeGap: string | null = null;
  const workModeUnknown: string | null = trust.workMode.conflictNote;

  if (normalizedUserModes.length > 0 && !ignoreWorkMode) {
    if (trust.workMode.hasConflict) {
      // Only let conflict through if user explicitly allows remote when location text mentions remote (and flag warning!),
      // otherwise exclude when user wanted strictly on-site only vs conflicting Remote text
      const mentionsRemote = /\bremote\b/i.test(rawCombined);
      if (mentionsRemote && normalizedUserModes.includes('remote')) {
        workModeMatched = true;
      } else {
        workModeMatched = false;
        workModeGap = `Work mode conflict: source says ${trust.workMode.label}`;
      }
    } else if (!normalizedUserModes.includes(trust.workMode.storedMode)) {
      workModeMatched = false;
      workModeGap = `Work mode is ${trust.workMode.label} (selected: ${normalizedUserModes.join(', ')})`;
    } else {
      workModeNote = `Work mode matches (${trust.workMode.label})`;
    }
  } else if (normalizedUserModes.length > 0) {
    if (!trust.workMode.hasConflict && normalizedUserModes.includes(trust.workMode.storedMode)) {
      workModeNote = `Work mode matches (${trust.workMode.label})`;
    }
  }

  // Location verification (strict: never silently widen across countries)
  let locationMatched = true;
  let locationNote: string | null = null;
  let locationGap: string | null = null;
  let locationUnknown: string | null = null;

  const cleanedPrefs = preferredCities.map(c => c.trim()).filter(Boolean);
  if (cleanedPrefs.length > 0 && !ignoreLocation) {
    let matchedPrefLabel: string | null = null;

    const wantsGlobalRemote = cleanedPrefs.some(p => /^(remote|remote \/ anywhere|anywhere|worldwide|global)$/i.test(p));
    const jobClaimsWorldwide =
      /\bworldwide\b/i.test(jobCountryLower) && !trust.isWorldwideClaimedButRestricted;

    for (const pref of cleanedPrefs) {
      const prefLower = pref.toLowerCase();
      if (/^(remote|remote \/ anywhere|anywhere|worldwide|global)$/i.test(prefLower)) {
        if (jobClaimsWorldwide && trust.workMode.storedMode === 'remote' && !trust.workMode.hasConflict) {
          matchedPrefLabel = 'Worldwide Remote';
          break;
        }
        continue;
      }

      const resolvedCountry = COUNTRY_NAME_MAP.get(prefLower);
      if (resolvedCountry) {
        const targetCountryLower = resolvedCountry.toLowerCase();
        if (jobCountryLower === targetCountryLower) {
          matchedPrefLabel = resolvedCountry;
          break;
        }
        if (
          trust.isWorldwideClaimedButRestricted &&
          trust.restrictedPlaces.some(rp => {
            const c = CITY_TO_COUNTRY.get(rp.toLowerCase()) || COUNTRY_NAME_MAP.get(rp.toLowerCase());
            return c?.toLowerCase() === targetCountryLower;
          })
        ) {
          matchedPrefLabel = resolvedCountry;
          break;
        }
        continue;
      }

      // Specific city selected (e.g. Bengaluru, Hyderabad, Tokyo, London)
      const aliases = getCityAliases(prefLower);
      if (aliases.some(alias => containsWholeWord(rawCombined, alias))) {
        matchedPrefLabel = pref;
        break;
      }

      // Also match restricted city list if Makersite-type row lists Berlin/London/Porto
      if (trust.restrictedPlaces.some(rp => aliases.some(alias => rp.toLowerCase().includes(alias)))) {
        matchedPrefLabel = pref;
        break;
      }

      // Same-country remote (e.g. user selected Bengaluru [India] + remote workMode, job is Remote in India)
      const parentCountry = CITY_TO_COUNTRY.get(prefLower);
      if (
        parentCountry &&
        jobCountryLower === parentCountry.toLowerCase() &&
        trust.workMode.storedMode === 'remote' &&
        !trust.workMode.hasConflict &&
        normalizedUserModes.includes('remote') &&
        !/\b(mumbai|pune|hyderabad|chennai|delhi|kolkata|san francisco|new york|london|berlin|munich)\b/i.test(rawCombined)
      ) {
        matchedPrefLabel = `${pref} (${parentCountry} Remote)`;
        break;
      }
    }

    if (!matchedPrefLabel && wantsGlobalRemote && jobCountryLower === 'remote (region unspecified)') {
      // Unspecified region is an unknown rather than verified worldwide; keep explicit if user requested Remote / Anywhere
      matchedPrefLabel = 'Remote (region unspecified)';
      locationUnknown = 'Remote region/country eligibility is not confirmed by source';
    }

    if (matchedPrefLabel) {
      locationMatched = true;
      locationNote = `Location matches selection (${matchedPrefLabel})`;
    } else {
      locationMatched = false;
      const actualPlace = modeDisplay.locationText || job.country || job.location || 'Another location';
      locationGap = `Outside selected locations (${cleanedPrefs.join(', ')}): job is in ${actualPlace}`;
    }
  } else {
    if (cleanedPrefs.length === 0) {
      locationUnknown = 'No city/country filter set — matching across all locations';
    }
    if (trust.isWorldwideClaimedButRestricted && trust.eligibilityNote) {
      locationUnknown = `Source restricts location: ${trust.eligibilityNote}`;
    }
  }

  return {
    trust,
    modeDisplay,
    locationMatched,
    workModeMatched,
    locationNote,
    workModeNote,
    locationGap,
    workModeGap,
    locationUnknown,
    workModeUnknown
  };
}

function extractRoleDomainTags(text: string): Set<string> {
  const lower = text.toLowerCase();
  const tags = new Set<string>();
  if (/\b(frontend|front[- ]?end|react|next\.js|angular|vue|ui engineer)\b/i.test(lower)) tags.add('frontend');
  if (/\b(backend|back[- ]?end|server|api|django|fastapi|spring|node\.js|golang|\bgo\b|python developer)\b/i.test(lower)) tags.add('backend');
  if (/\b(full[- ]?stack|fullstack)\b/i.test(lower)) tags.add('fullstack');
  if (/\b(machine learning|deep learning|\bml\b|\bai\b|llm|nlp|pytorch|tensorflow|computer vision)\b/i.test(lower)) tags.add('ml');
  if (/\b(data scientist|data science)\b/i.test(lower)) tags.add('datascience');
  if (/\b(data engineer|etl|spark|airflow|data pipeline)\b/i.test(lower)) tags.add('dataeng');
  if (/\b(data analyst|analytics|bi\b)\b/i.test(lower)) tags.add('analyst');
  if (/\b(devops|sre|reliability|cloud|kubernetes|terraform|infrastructure|platform engineer)\b/i.test(lower)) tags.add('infra');
  if (/\b(mobile|android|ios|flutter|react native|kotlin|swift)\b/i.test(lower)) tags.add('mobile');
  if (/\b(qa|sdet|test engineer|automation engineer|playwright|selenium)\b/i.test(lower)) tags.add('qa');
  if (/\b(security|appsec|cybersecurity|infosec)\b/i.test(lower)) tags.add('security');
  if (/\b(product designer|ui\/ux|ux\/ui|figma|design systems)\b/i.test(lower)) tags.add('design');
  if (/\b(product manager|product management)\b/i.test(lower)) tags.add('pm');
  if (/\b(intern|internship|co-op)\b/i.test(lower)) tags.add('intern');
  if (/\b(software engineer|software developer|\bsde\b|graduate software|associate software)\b/i.test(lower)) tags.add('general_swe');
  return tags;
}

function evaluateRoleAlignment(
  jobTitle: string,
  jobDescription: string,
  targetRoles: string[]
): {
  matched: boolean;
  matchedRoleLabel: string | null;
  points: number;
} {
  const cleanedRoles = targetRoles.map(r => r.trim()).filter(Boolean);
  if (cleanedRoles.length === 0) {
    return { matched: true, matchedRoleLabel: null, points: 15 };
  }

  const titleLower = jobTitle.toLowerCase();
  const jobTitleDomains = extractRoleDomainTags(jobTitle);
  const jobFullDomains = extractRoleDomainTags(`${jobTitle} ${jobDescription.slice(0, 600)}`);

  // Exact or near-exact title match
  for (const role of cleanedRoles) {
    const roleLower = role.toLowerCase();
    if (titleLower.includes(roleLower)) {
      return { matched: true, matchedRoleLabel: role, points: 25 };
    }
  }

  // Domain-level matching (prevents false hits between e.g. Frontend vs ML Engineer just because of "Engineer")
  for (const role of cleanedRoles) {
    const targetDomains = extractRoleDomainTags(role);
    targetDomains.delete('general_swe');

    if (targetDomains.size === 0) {
      // User picked generic "Software Engineer" / "SDE" / "Associate Software Engineer"
      if (jobTitleDomains.has('general_swe') || jobTitleDomains.has('fullstack') || jobTitleDomains.has('backend') || jobTitleDomains.has('frontend')) {
        return { matched: true, matchedRoleLabel: role, points: 22 };
      }
      // Or strong generic token match excluding generic "engineer"/"developer"
      const tokens = role.toLowerCase().split(/[\s/,]+/).filter(t => t.length >= 3 && !['engineer', 'developer', 'software'].includes(t));
      if (tokens.some(tok => containsWholeWord(titleLower, tok))) {
        return { matched: true, matchedRoleLabel: role, points: 18 };
      }
      continue;
    }

    // Specific role domains exist (e.g. ML, Frontend, Backend, DevOps, Design)
    if (targetDomains.has('fullstack')) {
      if (jobTitleDomains.has('fullstack') || (jobTitleDomains.has('frontend') && jobTitleDomains.has('backend')) || jobTitleDomains.has('general_swe')) {
        return { matched: true, matchedRoleLabel: role, points: 23 };
      }
    }

    for (const dom of targetDomains) {
      if (dom === 'intern') continue;
      if (jobTitleDomains.has(dom) || (dom !== 'ml' && jobFullDomains.has(dom) && jobTitleDomains.has('general_swe'))) {
        return { matched: true, matchedRoleLabel: role, points: 23 };
      }
    }
  }

  return { matched: false, matchedRoleLabel: null, points: 0 };
}

function extractDocumentedJobSkills(job: MatchableCandidateJob): string[] {
  const fromExplicit = approvedSkills(job.skills);
  const desc = stripHtml(job.job_description || '').slice(0, 3000);
  const fromText = extractResumeKeywords(`${job.job_title || ''} ${desc}`);
  const merged: string[] = [];
  const seen = new Set<string>();
  for (const s of [...fromExplicit, ...fromText]) {
    const clean = s.trim();
    const key = clean.toLowerCase();
    if (!clean || seen.has(key)) continue;
    seen.add(key);
    merged.push(clean);
  }
  return merged.slice(0, 12);
}

/**
 * Evaluates a single job against candidate preferences + optional resume evidence.
 * Returns structured matched requirements, gaps, unknowns, strict filter verdict,
 * and a capped, evidence-calibrated alignment score without invented certainty.
 */
export function evaluateJobSuitability(
  job: MatchableCandidateJob,
  options: {
    resumeText?: string | null;
    preferences: UserPreferenceCriteria;
    matchingMode?: MatchingMode;
    broaden?: BroadenOptions;
  }
): MatchedJobRecommendation {
  const matchingMode: MatchingMode = options.matchingMode || 'resume_and_preferences';
  const broaden = options.broaden || {};
  const resumeText = matchingMode === 'preferences_only' ? '' : (options.resumeText || '').trim();
  const hasResume = resumeText.length > 0;
  const prefs = options.preferences;

  const userLevel = normalizeExperienceLevel(prefs.experienceLevel);
  const jobSeniority = extractJobSeniority(job);
  const seniorityCheck = checkSeniorityFit(userLevel, jobSeniority);

  const locWork = evaluateLocationAndWorkMode(
    job,
    matchingMode === 'resume_only' ? [] : prefs.preferredCities,
    matchingMode === 'resume_only' ? [] : prefs.workModes,
    Boolean(broaden.ignoreLocation || matchingMode === 'resume_only'),
    Boolean(broaden.ignoreWorkMode || matchingMode === 'resume_only')
  );

  const effectiveRoles =
    matchingMode === 'resume_only'
      ? inferRolesFromResume(resumeText, extractResumeKeywords(resumeText))
      : prefs.targetRoles;

  const roleCheck = evaluateRoleAlignment(
    job.job_title || '',
    stripHtml(job.job_description || ''),
    effectiveRoles
  );
  const roleGatePassed =
    matchingMode === 'resume_only' ||
    Boolean(broaden.ignoreRoles) ||
    effectiveRoles.length === 0 ||
    roleCheck.matched;

  // Pay / Visa criteria
  let payVisaPassed = true;
  const payVisaGaps: string[] = [];
  const payVisaUnknowns: string[] = [];
  const payVisaMatched: string[] = [];

  if (matchingMode !== 'resume_only') {
    if (prefs.visaOnly) {
      if (job.visa_sponsorship) {
        payVisaMatched.push('Mentions visa sponsorship / relocation');
      } else {
        payVisaPassed = false;
        payVisaGaps.push('Visa sponsorship not stated (Visa-only preference active)');
      }
    }
    if (prefs.minSalary && prefs.minSalary > 0) {
      if (!job.salary_disclosed) {
        payVisaPassed = false;
        payVisaGaps.push(`Salary undisclosed (minimum preference: ₹${prefs.minSalary.toLocaleString('en-IN')}/yr)`);
      } else if (!payMeetsThreshold(job, prefs.minSalary, 'annual')) {
        payVisaPassed = false;
        payVisaGaps.push(`Disclosed salary below ₹${prefs.minSalary.toLocaleString('en-IN')}/yr threshold`);
      } else {
        payVisaMatched.push('Meets minimum annual pay preference');
      }
    }
    if (prefs.minStipend && prefs.minStipend > 0) {
      if (!job.salary_disclosed) {
        payVisaPassed = false;
        payVisaGaps.push(`Stipend undisclosed (minimum preference: ₹${prefs.minStipend.toLocaleString('en-IN')}/mo)`);
      } else if (!payMeetsThreshold(job, prefs.minStipend, 'monthly')) {
        payVisaPassed = false;
        payVisaGaps.push(`Disclosed stipend below ₹${prefs.minStipend.toLocaleString('en-IN')}/mo threshold`);
      } else {
        payVisaMatched.push('Meets minimum stipend preference');
      }
    }
  }

  if (!job.salary_disclosed && !prefs.minSalary && !prefs.minStipend) {
    payVisaUnknowns.push('Compensation undisclosed by source');
  }
  if (!prefs.visaOnly && !job.visa_sponsorship) {
    payVisaUnknowns.push('Visa sponsorship / work authorization details not explicitly stated');
  }

  // Skills & documented requirements comparison
  const documentedJobSkills = extractDocumentedJobSkills(job);
  const resumeLower = resumeText.toLowerCase();
  const matchedSkills: string[] = [];
  const missingSkills: string[] = [];

  if (hasResume && documentedJobSkills.length > 0) {
    for (const sk of documentedJobSkills) {
      if (containsWholeWord(resumeLower, sk)) {
        matchedSkills.push(sk);
      } else {
        missingSkills.push(sk);
      }
    }
  }

  // Assemble Matched / Gaps / Unknowns
  const matchedRequirements: string[] = [];
  const gaps: string[] = [];
  const unknowns: string[] = [];

  if (roleCheck.matched && roleCheck.matchedRoleLabel) {
    matchedRequirements.push(`Role matches "${roleCheck.matchedRoleLabel}"`);
  } else if (effectiveRoles.length > 0 && !roleCheck.matched) {
    gaps.push(`Role outside selected targets (${effectiveRoles.slice(0, 3).join(', ')})`);
  }

  if (seniorityCheck.matchedNote) matchedRequirements.push(seniorityCheck.matchedNote);
  if (seniorityCheck.gapNote) gaps.push(seniorityCheck.gapNote);
  if (seniorityCheck.unknownNote) unknowns.push(seniorityCheck.unknownNote);

  if (locWork.locationNote) matchedRequirements.push(locWork.locationNote);
  if (locWork.locationGap) gaps.push(locWork.locationGap);
  if (locWork.locationUnknown) unknowns.push(locWork.locationUnknown);

  if (locWork.workModeNote) matchedRequirements.push(locWork.workModeNote);
  if (locWork.workModeGap) gaps.push(locWork.workModeGap);
  if (locWork.workModeUnknown) unknowns.push(locWork.workModeUnknown);

  if (matchingMode === 'preferences_only') {
    unknowns.push('Skills not compared against resume ("My Choices Only" mode active)');
  } else if (!hasResume) {
    unknowns.push('No resume provided — skill requirements could not be verified');
  } else if (documentedJobSkills.length === 0) {
    unknowns.push('Specific technical skills not clearly itemized in listing description');
  } else {
    if (matchedSkills.length > 0) {
      matchedRequirements.push(`Documented skills matched: ${matchedSkills.slice(0, 6).join(', ')}`);
    }
    if (missingSkills.length > 0) {
      gaps.push(`Listed requirements not seen in resume: ${missingSkills.slice(0, 5).join(', ')}`);
    }
  }

  matchedRequirements.push(...payVisaMatched);
  gaps.push(...payVisaGaps);
  unknowns.push(...payVisaUnknowns);

  // Calibrated weighted score (never overstated by keyword hits alone)
  let score = 0;
  if (matchingMode === 'preferences_only') {
    const rolePts = roleCheck.matched ? 30 : 5;
    const expPts = Math.round((seniorityCheck.points / 25) * 30);
    const locPts = locWork.locationMatched ? 25 : 0;
    const modePts = locWork.workModeMatched ? 15 : 0;
    score = rolePts + expPts + locPts + modePts;
  } else {
    const skillPts =
      hasResume && documentedJobSkills.length > 0
        ? Math.round((matchedSkills.length / documentedJobSkills.length) * 35)
        : 8;
    const rolePts = roleCheck.points; // max 25
    const expPts = Math.round((seniorityCheck.points / 25) * 20); // max 20
    const locPts = locWork.locationMatched ? 12 : 0;
    const modePts = locWork.workModeMatched ? 8 : 0;
    score = skillPts + rolePts + expPts + locPts + modePts;
  }

  // Hard honesty caps on critical blockers
  if (seniorityCheck.severeMismatch) {
    score = Math.min(score, 32);
  } else if (!seniorityCheck.compatible) {
    score = Math.min(score, 48);
  }
  if (!locWork.locationMatched) {
    score = Math.min(score, 42);
  }
  if (!locWork.workModeMatched) {
    score = Math.min(score, 48);
  }
  if (matchingMode !== 'preferences_only' && documentedJobSkills.length === 0) {
    score = Math.min(score, 68);
  }
  if (!jobSeniority.isExplicit) {
    score = Math.min(score, 78);
  }

  score = Math.max(5, Math.min(96, score));

  const rejectionReasons: string[] = [];
  if (!locWork.locationMatched && locWork.locationGap) rejectionReasons.push(locWork.locationGap);
  if (!locWork.workModeMatched && locWork.workModeGap) rejectionReasons.push(locWork.workModeGap);
  if (!seniorityCheck.compatible && !broaden.ignoreSeniority && seniorityCheck.gapNote) {
    rejectionReasons.push(seniorityCheck.gapNote);
  }
  if (!roleGatePassed) {
    rejectionReasons.push(`Role outside selected target roles (${effectiveRoles.join(', ')})`);
  }
  if (!payVisaPassed) {
    rejectionReasons.push(...payVisaGaps);
  }

  const matchesStrictFilters =
    locWork.locationMatched &&
    locWork.workModeMatched &&
    (seniorityCheck.compatible || Boolean(broaden.ignoreSeniority)) &&
    roleGatePassed &&
    payVisaPassed;

  const hasBlockers = seniorityCheck.severeMismatch || !seniorityCheck.compatible || !locWork.locationMatched || !locWork.workModeMatched;
  const knownDimensions =
    Number(jobSeniority.isExplicit) +
    Number(documentedJobSkills.length > 0) +
    Number(!locWork.workModeUnknown) +
    Number(hasResume || matchingMode === 'preferences_only');

  const evidenceLevel: MatchedJobRecommendation['evidenceLevel'] =
    knownDimensions >= 4 ? 'High Evidence' : knownDimensions >= 2 ? 'Partial Evidence' : 'Limited Source Info';

  const fitTier: MatchedJobRecommendation['fitTier'] =
    !hasBlockers && score >= 70 && evidenceLevel !== 'Limited Source Info'
      ? 'Strong Alignment'
      : !seniorityCheck.severeMismatch && score >= 45
      ? 'Moderate Alignment'
      : 'Low Alignment';

  const scoreLabel =
    matchingMode === 'preferences_only'
      ? `${score}% Preference Match`
      : `${score}% Est. Alignment`;

  const fitReason =
    matchedRequirements.slice(0, 2).join(' · ') ||
    gaps[0] ||
    'Limited job details available — verify directly on source.';

  return {
    job_id: job.job_id,
    job_title: job.job_title,
    company_name: job.company_name,
    company_website: job.company_website,
    company_logo_url: job.company_logo_url,
    location: locWork.modeDisplay.locationText,
    country: job.country,
    remote_status: locWork.trust.workMode.hasConflict ? 'uncertain' : locWork.trust.workMode.storedMode,
    application_url: job.application_url,
    matchScore: score,
    matchedSkills: matchedSkills.slice(0, 8),
    fitReason,
    displayLocation: locWork.modeDisplay.locationText,
    workModeLabel: locWork.modeDisplay.workModeLabel,
    workModeConflict: locWork.modeDisplay.conflictNote,
    eligibilityRestriction: locWork.trust.eligibilityNote,
    experienceRequired: jobSeniority.label,
    fitTier,
    evidenceLevel,
    scoreLabel,
    matchedRequirements,
    gaps,
    unknowns,
    matchesStrictFilters,
    rejectionReasons
  };
}

/**
 * Backward-compatible wrapper preserving callers such as /api/chat while using
 * the upgraded seniority/location/evidence evaluator under the hood.
 */
export function scoreJobForResume(
  job: MatchableCandidateJob,
  resumeText: string,
  targetRoles: string[] = [],
  preferredCities: string[] = [],
  extra?: Partial<Pick<UserPreferenceCriteria, 'workModes' | 'experienceLevel' | 'minSalary' | 'minStipend' | 'visaOnly'>>
): MatchedJobRecommendation {
  return evaluateJobSuitability(job, {
    resumeText,
    preferences: {
      targetRoles,
      preferredCities,
      workModes: extra?.workModes || ['remote', 'onsite', 'hybrid'],
      experienceLevel: extra?.experienceLevel || (resumeText ? inferExperienceLevelFromText(resumeText) : 'entry'),
      minSalary: extra?.minSalary,
      minStipend: extra?.minStipend,
      visaOnly: extra?.visaOnly
    },
    matchingMode: 'resume_and_preferences'
  });
}

export function filterAndRankCandidateJobs(
  candidateJobs: MatchableCandidateJob[],
  options: {
    resumeText?: string | null;
    preferences: UserPreferenceCriteria;
    matchingMode?: MatchingMode;
    broaden?: BroadenOptions;
    limit?: number;
  }
): {
  matchedJobs: MatchedJobRecommendation[];
  diagnostics: NarrowedOutDiagnostics;
} {
  const matchingMode: MatchingMode = options.matchingMode || 'resume_and_preferences';
  const broaden = options.broaden || {};
  const userLevel = normalizeExperienceLevel(options.preferences.experienceLevel);

  let excludedByLocation = 0;
  let excludedByWorkMode = 0;
  let excludedBySeniority = 0;
  let excludedByRole = 0;
  let excludedByPayOrVisa = 0;

  const passing: MatchedJobRecommendation[] = [];

  for (const job of candidateJobs) {
    const evaluated = evaluateJobSuitability(job, options);
    if (evaluated.matchesStrictFilters) {
      passing.push(evaluated);
      continue;
    }

    // Track per-dimension exclusion counts accurately for the empty-state broaden prompt
    const trust = evaluateLocationAndWorkMode(
      job,
      matchingMode === 'resume_only' ? [] : options.preferences.preferredCities,
      matchingMode === 'resume_only' ? [] : options.preferences.workModes,
      Boolean(broaden.ignoreLocation || matchingMode === 'resume_only'),
      Boolean(broaden.ignoreWorkMode || matchingMode === 'resume_only')
    );
    if (!trust.locationMatched) excludedByLocation++;
    if (!trust.workModeMatched) excludedByWorkMode++;

    const sen = checkSeniorityFit(userLevel, extractJobSeniority(job));
    if (!sen.compatible && !broaden.ignoreSeniority) excludedBySeniority++;

    const effectiveRoles =
      matchingMode === 'resume_only'
        ? inferRolesFromResume(options.resumeText || '', extractResumeKeywords(options.resumeText || ''))
        : options.preferences.targetRoles;
    if (
      matchingMode !== 'resume_only' &&
      !broaden.ignoreRoles &&
      effectiveRoles.length > 0 &&
      !evaluateRoleAlignment(job.job_title || '', stripHtml(job.job_description || ''), effectiveRoles).matched
    ) {
      excludedByRole++;
    }

    if (
      evaluated.rejectionReasons.some(
        r => r.includes('Visa') || r.includes('Salary') || r.includes('Stipend') || r.includes('salary') || r.includes('stipend')
      )
    ) {
      excludedByPayOrVisa++;
    }
  }

  passing.sort((a, b) => b.matchScore - a.matchScore);
  // Employers often post one opening several times. Show the best match once.
  const shown = new Set<string>();
  const distinct = passing.filter(job => {
    const key = [job.job_title, job.company_name, job.location].map(part => (part || '').toLowerCase().replace(/\s+/g, ' ').trim()).join('|');
    return !shown.has(key) && Boolean(shown.add(key));
  });
  const matchedJobs = distinct.slice(0, options.limit ?? 10);

  return {
    matchedJobs,
    diagnostics: {
      totalScanned: candidateJobs.length,
      strictMatchedCount: distinct.length,
      excludedByLocation,
      excludedByWorkMode,
      excludedBySeniority,
      excludedByRole,
      excludedByPayOrVisa
    }
  };
}

export async function analyzeResumeAndPreferences(
  resumeText: string,
  parsedHint?: Partial<ParsedResumeResult>,
  options: { allowLlm?: boolean } = {}
): Promise<ResumePreferenceRecommendation> {
  const skills = parsedHint?.skills && parsedHint.skills.length > 0
    ? parsedHint.skills
    : extractResumeKeywords(resumeText);

  const deterministicRoles = parsedHint?.suggestedRoles && parsedHint.suggestedRoles.length > 0
    ? parsedHint.suggestedRoles
    : inferRolesFromResume(resumeText, skills);

  const deterministicLevel =
    parsedHint?.experienceLevel || inferExperienceLevelFromText(resumeText);

  const deterministicCities = parsedHint?.suggestedCities || [];
  const deterministicWorkModes: Array<'remote' | 'onsite' | 'hybrid'> =
    parsedHint?.suggestedWorkModes && parsedHint.suggestedWorkModes.length > 0
      ? parsedHint.suggestedWorkModes
      : ['remote', 'onsite', 'hybrid'];

  const fallbackSummary = skills.length > 0
    ? `Detected background in ${skills.slice(0, 6).join(', ')}. Resume signals point to ${deterministicRoles.slice(0, 3).join(', ')} at the ${deterministicLevel} level.`
    : `Resume processed. Suggested roles based on your text: ${deterministicRoles.slice(0, 3).join(', ')} (${deterministicLevel} level).`;

  const fallbackAdvice = `Prioritize ${deterministicRoles.slice(0, 3).join(', ')} roles${
    deterministicCities.length > 0 ? ` in ${deterministicCities.slice(0, 3).join(', ')}` : ' matching your selected locations'
  } at ${deterministicLevel} level.`;

  if (!options.allowLlm || !resumeText.trim()) {
    return {
      targetRoles: deterministicRoles,
      preferredCities: deterministicCities,
      workModes: deterministicWorkModes,
      experienceLevel: deterministicLevel,
      detectedSkills: skills,
      summary: fallbackSummary,
      suitabilityAdvice: fallbackAdvice,
      usedLlm: false
    };
  }

  const geminiApiKey = process.env.GEMINI_API_KEY;
  const geminiModel = process.env.GEMINI_MODEL || 'gemini-3.5-flash-lite';
  const hfApiKey = process.env.HF_API_KEY || process.env.HF_TOKEN;
  const hfModel = process.env.HF_MODEL || 'openai/gpt-oss-120b:fastest';

  const prompt = `Analyze this candidate resume and return ONLY a valid JSON object (no markdown fences) with these exact keys:
{
  "targetRoles": ["3 to 5 specific job titles grounded strictly in the resume; do NOT include Senior/Staff/Lead for students, interns, or <2 yrs experience"],
  "experienceLevel": "one of: intern, graduate, entry, mid, senior",
  "preferredCities": ["up to 4 cities or countries explicitly mentioned in the resume (exclude Remote here)"],
  "workModes": ["subset of remote, hybrid, onsite"],
  "summary": "2 concise factual sentences grounded only in the resume",
  "suitabilityAdvice": "2 concise sentences explaining suitable roles and key gaps to watch"
}

Resume text (truncated to 6000 chars):
${resumeText.slice(0, 6000)}`;

  const normalizeAiPayload = (rawText: string): ResumePreferenceRecommendation | null => {
    const cleaned = rawText.trim().replace(/^```json\s*/i, '').replace(/```$/, '').trim();
    const jsonSlice = cleaned.match(/\{[\s\S]*\}/)?.[0] || cleaned;
    const parsedJson = JSON.parse(jsonSlice);

    const validLevels = new Set(['intern', 'graduate', 'entry', 'mid', 'senior']);
    const validModes = new Set(['remote', 'onsite', 'hybrid']);

    const aiRoles = Array.isArray(parsedJson.targetRoles)
      ? parsedJson.targetRoles.filter((r: unknown): r is string => typeof r === 'string' && r.trim().length > 1).slice(0, 5)
      : [];
    const aiCities = Array.isArray(parsedJson.preferredCities)
      ? parsedJson.preferredCities
          .filter((c: unknown): c is string => typeof c === 'string' && c.trim().length > 1 && c.trim().toLowerCase() !== 'remote')
          .slice(0, 5)
      : [];
    const aiModes = Array.isArray(parsedJson.workModes)
      ? parsedJson.workModes.filter((m: unknown): m is 'remote' | 'onsite' | 'hybrid' => typeof m === 'string' && validModes.has(m))
      : [];
    const aiLevel: ExperienceLevel = validLevels.has(parsedJson.experienceLevel)
      ? parsedJson.experienceLevel
      : deterministicLevel;

    // Never allow LLM to inflate a student/intern into senior when text clearly shows 0-1 yrs
    const safeLevel =
      deterministicLevel === 'intern' && (aiLevel === 'mid' || aiLevel === 'senior')
        ? deterministicLevel
        : aiLevel;

    return {
      targetRoles: aiRoles.length > 0 ? aiRoles : deterministicRoles,
      preferredCities: aiCities.length > 0 ? aiCities : deterministicCities,
      workModes: aiModes.length > 0 ? aiModes : deterministicWorkModes,
      experienceLevel: safeLevel,
      detectedSkills: skills,
      summary: typeof parsedJson.summary === 'string' && parsedJson.summary.trim() ? parsedJson.summary.trim() : fallbackSummary,
      suitabilityAdvice:
        typeof parsedJson.suitabilityAdvice === 'string' && parsedJson.suitabilityAdvice.trim()
          ? parsedJson.suitabilityAdvice.trim()
          : fallbackAdvice,
      usedLlm: true
    };
  };

  if (geminiApiKey) {
    try {
      const ai = new GoogleGenAI({ apiKey: geminiApiKey });
      const response = await ai.models.generateContent({
        model: geminiModel,
        contents: [{ role: 'user', parts: [{ text: prompt }] }],
        config: { responseMimeType: 'application/json' }
      });

      const result = response?.text ? normalizeAiPayload(response.text) : null;
      if (result) return result;
    } catch (err) {
      console.warn('[AI Resume Analyzer Gemini Fallback]:', getErrorMessage(err) || err);
    }
  }

  if (hfApiKey) {
    try {
      const hfRes = await fetch('https://router.huggingface.co/v1/chat/completions', {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${hfApiKey}`,
          'Content-Type': 'application/json'
        },
        body: JSON.stringify({
          model: hfModel,
          messages: [{ role: 'user', content: prompt }],
          max_tokens: 450
        }),
        signal: AbortSignal.timeout(15000)
      });
      if (hfRes.ok) {
        const data = await hfRes.json();
        const hfText = data?.choices?.[0]?.message?.content;
        const result = typeof hfText === 'string' ? normalizeAiPayload(hfText) : null;
        if (result) return result;
      }
    } catch (err) {
      console.warn('[AI Resume Analyzer HF Fallback]:', getErrorMessage(err) || err);
    }
  }

  return {
    targetRoles: deterministicRoles,
    preferredCities: deterministicCities,
    workModes: deterministicWorkModes,
    experienceLevel: deterministicLevel,
    detectedSkills: skills,
    summary: fallbackSummary,
    suitabilityAdvice: fallbackAdvice,
    usedLlm: false
  };
}
