import { NextRequest, NextResponse } from 'next/server';
import { prisma } from '@/lib/prisma';
import type { Prisma } from '@prisma/client';
import { requireUserSession } from '@/lib/authGuard';
import { parsePayThreshold } from '@/lib/compensation';
import { COUNTRY_CITY_MAP } from '@/data/preferencesCatalog';
import {
  analyzeResumeAndPreferences,
  filterAndRankCandidateJobs,
  normalizeExperienceLevel,
  type BroadenOptions,
  type MatchingMode,
  type ResumePreferenceRecommendation,
  type UserPreferenceCriteria
} from '@/lib/resume/analyzeResume';
import { getErrorMessage } from '@/lib/errorMessage';

export const dynamic = 'force-dynamic';
export const maxDuration = 60;

const JOB_RECOMMENDATION_SELECT = {
  job_id: true,
  job_title: true,
  company_name: true,
  company_website: true,
  company_logo_url: true,
  location: true,
  locationTextOriginal: true,
  city: true,
  country: true,
  remote_status: true,
  application_url: true,
  skills: true,
  job_description: true,
  experience_required: true,
  job_type: true,
  visa_sponsorship: true,
  salary_disclosed: true,
  salary_min: true,
  salary_max: true,
  salary_currency: true,
  salary_period: true,
  salary_inr_min: true,
  salary_inr_max: true
} as const satisfies Prisma.JobSelect;

function sanitizeStringList(input: unknown, maxItems = 20): string[] {
  if (!Array.isArray(input)) return [];
  return input
    .filter((v): v is string => typeof v === 'string' && v.trim().length > 0)
    .map(v => v.trim().slice(0, 120))
    .slice(0, maxItems);
}

function buildLocationHintsForQuery(preferredCities: string[]): Prisma.JobWhereInput[] {
  const hints: Prisma.JobWhereInput[] = [];
  const cityToCountry = new Map<string, string>();
  for (const g of COUNTRY_CITY_MAP) {
    for (const c of g.cities) cityToCountry.set(c.toLowerCase(), g.country);
  }

  for (const item of preferredCities) {
    const clean = item.trim();
    if (!clean) continue;
    if (/^(remote|remote \/ anywhere|anywhere|worldwide|global)$/i.test(clean)) {
      hints.push({ country: 'Worldwide' });
      hints.push({ remote_status: 'remote' });
      continue;
    }
    hints.push({ country: { equals: clean, mode: 'insensitive' } });
    hints.push({ location: { contains: clean, mode: 'insensitive' } });
    hints.push({ city: { contains: clean, mode: 'insensitive' } });
    const parentCountry = cityToCountry.get(clean.toLowerCase());
    if (parentCountry) {
      hints.push({ country: { equals: parentCountry, mode: 'insensitive' } });
    }
  }
  return hints;
}

function suggestionsDifferFromCurrent(
  suggested: ResumePreferenceRecommendation,
  current: UserPreferenceCriteria
): boolean {
  const normList = (arr: string[]) =>
    Array.from(new Set(arr.map(x => x.trim().toLowerCase()).filter(Boolean))).sort().join('|');
  if (normalizeExperienceLevel(suggested.experienceLevel) !== normalizeExperienceLevel(current.experienceLevel)) {
    return true;
  }
  if (normList(suggested.targetRoles) !== normList(current.targetRoles)) {
    return true;
  }
  if (normList(suggested.preferredCities) !== normList(current.preferredCities) && suggested.preferredCities.length > 0) {
    return true;
  }
  return false;
}

/**
 * POST /api/user/resume/recommend
 * Evaluates and ranks active jobs strictly against the user's current choices (roles, experience,
 * work mode, selected cities/countries) and optional resume evidence, without silently overwriting
 * manual preference edits.
 */
export async function POST(req: NextRequest) {
  try {
    const { userId, user: sessionUser, errorResponse } = await requireUserSession();
    if (errorResponse || !sessionUser) return errorResponse!;

    const body = await req.json().catch(() => ({}));
    const rawMode = body?.matchingMode;
    const hasCustomResumeText = typeof body?.resumeText === 'string' && body.resumeText.trim().length > 0;
    const resumeText = hasCustomResumeText
      ? body.resumeText.trim().slice(0, 20000)
      : (sessionUser.resumeParsedText || '').trim();

    let matchingMode: MatchingMode = 'resume_and_preferences';
    if (rawMode === 'preferences_only' || rawMode === 'resume_and_preferences' || rawMode === 'resume_only') {
      matchingMode = rawMode;
    } else if (!resumeText) {
      matchingMode = 'preferences_only';
    }

    if (matchingMode !== 'preferences_only' && !resumeText) {
      return NextResponse.json(
        { error: 'Please upload or paste your resume first, or switch to "My Choices Only" mode.' },
        { status: 400 }
      );
    }

    const dbPreferences = await prisma.userPreference.findUnique({ where: { userId } });
    const reqPrefs =
      body?.preferences && typeof body.preferences === 'object' ? (body.preferences as Record<string, unknown>) : null;

    const activePreferences: UserPreferenceCriteria = {
      targetRoles: reqPrefs && Array.isArray(reqPrefs.targetRoles)
        ? sanitizeStringList(reqPrefs.targetRoles)
        : dbPreferences?.targetRoles || ['Software Engineer', 'SDE', 'Backend Developer'],
      preferredCities: reqPrefs && Array.isArray(reqPrefs.preferredCities)
        ? sanitizeStringList(reqPrefs.preferredCities)
        : dbPreferences?.preferredCities || [],
      workModes: reqPrefs && Array.isArray(reqPrefs.workModes) && reqPrefs.workModes.length > 0
        ? sanitizeStringList(reqPrefs.workModes)
        : dbPreferences?.workModes && dbPreferences.workModes.length > 0
        ? dbPreferences.workModes
        : ['remote', 'onsite', 'hybrid'],
      experienceLevel:
        reqPrefs && typeof reqPrefs.experienceLevel === 'string' && reqPrefs.experienceLevel.trim()
          ? normalizeExperienceLevel(reqPrefs.experienceLevel)
          : normalizeExperienceLevel(dbPreferences?.experienceLevel || 'entry'),
      minSalary:
        reqPrefs && reqPrefs.minSalary !== undefined
          ? parsePayThreshold(reqPrefs.minSalary)
          : dbPreferences?.minSalary ?? null,
      minStipend:
        reqPrefs && reqPrefs.minStipend !== undefined
          ? parsePayThreshold(reqPrefs.minStipend)
          : dbPreferences?.minStipend ?? null,
      visaOnly:
        reqPrefs && typeof reqPrefs.visaOnly === 'boolean'
          ? reqPrefs.visaOnly
          : Boolean(dbPreferences?.visaOnly)
    };

    const rawBroaden = body?.broaden && typeof body.broaden === 'object' ? (body.broaden as Record<string, unknown>) : {};
    const broaden: BroadenOptions = {
      ignoreLocation: Boolean(rawBroaden.ignoreLocation),
      ignoreWorkMode: Boolean(rawBroaden.ignoreWorkMode),
      ignoreSeniority: Boolean(rawBroaden.ignoreSeniority),
      ignoreRoles: Boolean(rawBroaden.ignoreRoles)
    };

    const shouldAnalyzeResume =
      matchingMode !== 'preferences_only' && body?.analyzeResume !== false && Boolean(resumeText);

    // First use grants both consents together. Terms without AI consent means it was withdrawn.
    const aiAllowed = Boolean(sessionUser.llmConsentGivenAt) || !sessionUser.tosAcceptedAt;

    if (shouldAnalyzeResume && aiAllowed && (!sessionUser.tosAcceptedAt || !sessionUser.llmConsentGivenAt)) {
      const now = new Date();
      await prisma.user.update({
        where: { id: userId },
        data: {
          tosAcceptedAt: sessionUser.tosAcceptedAt || now,
          llmConsentGivenAt: sessionUser.llmConsentGivenAt || now,
          consentVersion: '2026-12-v2'
        }
      });
    }

    const recommendation = shouldAnalyzeResume
      ? await analyzeResumeAndPreferences(resumeText, undefined, { allowLlm: aiAllowed })
      : null;

    // Never silently overwrite saved preferences that a user already edited or explicitly sent;
    // only persist initial defaults when no preference row existed yet AND confirmOverwrite or initial applyPreferences requested.
    let savedPreferencesRecord = dbPreferences;
    let preferencesApplied = false;
    if (body?.confirmOverwritePreferences === true && recommendation) {
      savedPreferencesRecord = await prisma.userPreference.upsert({
        where: { userId },
        update: {
          targetRoles: recommendation.targetRoles,
          preferredCities: recommendation.preferredCities,
          workModes: recommendation.workModes,
          experienceLevel: recommendation.experienceLevel
        },
        create: {
          userId,
          targetRoles: recommendation.targetRoles,
          preferredCities: recommendation.preferredCities,
          workModes: recommendation.workModes,
          experienceLevel: recommendation.experienceLevel,
          alertsEnabled: false
        }
      });
      activePreferences.targetRoles = savedPreferencesRecord.targetRoles;
      activePreferences.preferredCities = savedPreferencesRecord.preferredCities;
      activePreferences.workModes = savedPreferencesRecord.workModes;
      activePreferences.experienceLevel = savedPreferencesRecord.experienceLevel;
      preferencesApplied = true;
    } else if (body?.applyPreferences === true && !dbPreferences && !reqPrefs && recommendation) {
      savedPreferencesRecord = await prisma.userPreference.create({
        data: {
          userId,
          targetRoles: recommendation.targetRoles,
          preferredCities: recommendation.preferredCities,
          workModes: recommendation.workModes,
          experienceLevel: recommendation.experienceLevel,
          alertsEnabled: false
        }
      });
      activePreferences.targetRoles = savedPreferencesRecord.targetRoles;
      activePreferences.preferredCities = savedPreferencesRecord.preferredCities;
      activePreferences.workModes = savedPreferencesRecord.workModes;
      activePreferences.experienceLevel = savedPreferencesRecord.experienceLevel;
      preferencesApplied = true;
    }

    const locationHints =
      matchingMode !== 'resume_only' && !broaden.ignoreLocation && activePreferences.preferredCities.length > 0
        ? buildLocationHintsForQuery(activePreferences.preferredCities)
        : [];

    const [recentJobs, locationTargetedJobs] = await Promise.all([
      prisma.job.findMany({
        where: { is_expired: false },
        orderBy: { posted_date: 'desc' },
        take: 80,
        select: JOB_RECOMMENDATION_SELECT
      }),
      locationHints.length > 0
        ? prisma.job.findMany({
            where: { is_expired: false, OR: locationHints },
            orderBy: { posted_date: 'desc' },
            take: 60,
            select: JOB_RECOMMENDATION_SELECT
          })
        : Promise.resolve([])
    ]);

    const mergedById = new Map<string, (typeof recentJobs)[number]>();
    for (const j of locationTargetedJobs) mergedById.set(j.job_id, j);
    for (const j of recentJobs) {
      if (!mergedById.has(j.job_id)) mergedById.set(j.job_id, j);
    }

    const { matchedJobs, diagnostics } = filterAndRankCandidateJobs(Array.from(mergedById.values()), {
      resumeText,
      preferences: activePreferences,
      matchingMode,
      broaden,
      limit: 12
    });

    const hasUnappliedSuggestions = Boolean(
      recommendation && !preferencesApplied && suggestionsDifferFromCurrent(recommendation, activePreferences)
    );

    return NextResponse.json({
      matchingMode,
      activePreferences,
      broaden,
      recommendation,
      preferencesApplied,
      hasUnappliedSuggestions,
      matchedJobs,
      diagnostics
    });
  } catch (error) {
    return NextResponse.json({ error: getErrorMessage(error) || 'Could not analyze job matches.' }, { status: 500 });
  }
}
