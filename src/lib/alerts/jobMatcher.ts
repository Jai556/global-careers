import { payMeetsThreshold } from '../compensation';

export interface MatchableJob {
  job_id: string;
  job_title: string;
  company_name: string;
  country: string;
  location: string;
  remote_status: string;
  experience_required: string;
  visa_sponsorship: boolean;
  salary_period?: string | null;
  salary_disclosed?: boolean;
  job_type?: string;
  salary_inr_min?: number | null;
  salary_inr_max?: number | null;
  skills?: string[];
}

export interface MatchableUserPreference {
  targetRoles: string[];
  preferredCities: string[];
  workModes: string[];
  experienceLevel: string;
  alertsEnabled?: boolean;
  visaOnly?: boolean;
  minSalary?: number | null;
  minStipend?: number | null;
}

export interface JobMatchEvaluation {
  matches: boolean;
  reason: string;
}

function normalizeWorkModeToken(value: string): string {
  const v = (value || '').toLowerCase().trim();
  if (v === 'on-site' || v === 'onsite') return 'onsite';
  return v;
}

function doesExperienceMatch(jobTitle: string, jobExp: string, prefLevel: string): boolean {
  const titleLower = jobTitle.toLowerCase();
  const expLower = jobExp.toLowerCase();
  const level = (prefLevel || 'entry').toLowerCase();

  const isSeniorRole = /\b(staff|principal|director|vp |manager|architect|lead |5\+ years|6\+ years|7\+ years|8\+ years)\b/i.test(
    `${titleLower} ${expLower}`
  );
  const isInternRole = /\b(intern|internship|co-op)\b/i.test(`${titleLower} ${expLower}`);

  if (level === 'intern') {
    return isInternRole;
  }
  if (level === 'graduate') {
    if (isSeniorRole) return false;
    return true;
  }
  if (level === 'entry') {
    if (isSeniorRole) return false;
    return true;
  }
  if (level === 'mid') {
    return !/\b(director|vp )\b/i.test(titleLower);
  }
  return true;
}

/**
 * Evaluates whether a newly discovered job aligns with a user's saved preferences
 * for real-time Telegram job alerts.
 */
export function doesJobMatchUserPreferences(
  job: MatchableJob,
  prefs?: MatchableUserPreference | null
): JobMatchEvaluation {
  if (!prefs) {
    return { matches: false, reason: 'missing_preferences' };
  }
  if (prefs.alertsEnabled === false) {
    return { matches: false, reason: 'alerts_disabled' };
  }
  if (prefs.visaOnly && !job.visa_sponsorship) {
    return { matches: false, reason: 'visa_sponsorship_required' };
  }

  const internship = job.job_type === 'internship' || /\bintern(?:ship)?\b/i.test(job.job_title + ' ' + job.experience_required);
  if (internship && (prefs.minStipend || prefs.minSalary)) {
    if (!prefs.minStipend || job.salary_disclosed === false || !payMeetsThreshold(job, prefs.minStipend, 'monthly')) {
      return { matches: false, reason: 'stipend_mismatch' };
    }
  }
  if (!internship && prefs.minSalary && (job.salary_disclosed === false || !payMeetsThreshold(job, prefs.minSalary, 'annual'))) {
    return { matches: false, reason: 'salary_mismatch' };
  }

  // Work mode filter
  const allowedModes = new Set((prefs.workModes || ['remote', 'onsite', 'hybrid']).map(normalizeWorkModeToken));
  const jobMode = normalizeWorkModeToken(job.remote_status || 'onsite');
  if (allowedModes.size > 0 && !allowedModes.has(jobMode)) {
    return { matches: false, reason: 'work_mode_mismatch' };
  }

  // Experience alignment
  if (!doesExperienceMatch(job.job_title, job.job_type === 'internship' ? 'internship' : job.experience_required || '', prefs.experienceLevel)) {
    return { matches: false, reason: 'experience_mismatch' };
  }

  // Role title keyword overlap
  const targetRoles = (prefs.targetRoles || []).map(r => r.trim().toLowerCase()).filter(Boolean);
  const titleLower = job.job_title.toLowerCase();
  let matchedRole = '';

  if (targetRoles.length > 0) {
    for (const role of targetRoles) {
      const tokens = role
        .split(/[\s/,&-]+/)
        .map(t => t.trim())
        .filter(t => t.length >= 2 && !['developer', 'engineer', 'and', 'the', 'for'].includes(t));

      if (titleLower.includes(role) || (tokens.length > 0 && tokens.some(tok => titleLower.includes(tok)))) {
        matchedRole = role;
        break;
      }
      if (role.includes('software') && /\b(software|sde|developer|programmer)\b/i.test(titleLower)) {
        matchedRole = role;
        break;
      }
    }

    if (!matchedRole) {
      return { matches: false, reason: 'role_mismatch' };
    }
  }

  // Preferred cities/countries filter (remote roles always allowed if 'remote' mode is enabled)
  const cities = (prefs.preferredCities || []).map(c => c.trim().toLowerCase()).filter(Boolean);
  if (cities.length > 0 && jobMode !== 'remote') {
    const locCombined = `${job.location || ''} ${job.country || ''}`.toLowerCase();
    const locationMatched = cities.some(c => c === 'remote' || locCombined.includes(c));
    if (!locationMatched) {
      return { matches: false, reason: 'location_mismatch' };
    }
  }

  return {
    matches: true,
    reason: matchedRole ? `Matches "${matchedRole}"` : 'Matches preferences'
  };
}
