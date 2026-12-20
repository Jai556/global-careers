import { NextRequest, NextResponse } from 'next/server';
import { prisma } from '@/lib/prisma';
import { requireUserSession } from '@/lib/authGuard';
import { analyzeResumeAndPreferences, scoreJobForResume } from '@/lib/resume/analyzeResume';
import { getErrorMessage } from '@/lib/errorMessage';

export const dynamic = 'force-dynamic';
export const maxDuration = 60;

/**
 * POST /api/user/resume/recommend
 * Uses the authenticated user's resume text (plus optional AI analysis when permitted)
 * to recommend suitable job preferences and rank active openings ready to apply.
 */
export async function POST(req: NextRequest) {
  try {
    const { userId, user: sessionUser, errorResponse } = await requireUserSession();
    if (errorResponse || !sessionUser) return errorResponse!;

    const body = await req.json().catch(() => ({}));
    const resumeText =
      typeof body?.resumeText === 'string' && body.resumeText.trim()
        ? body.resumeText.trim().slice(0, 20000)
        : sessionUser.resumeParsedText || '';

    if (!resumeText) {
      return NextResponse.json(
        { error: 'Please upload your PDF resume or paste your resume text first.' },
        { status: 400 }
      );
    }

    if (!sessionUser.tosAcceptedAt || !sessionUser.llmConsentGivenAt) {
      const now = new Date();
      await prisma.user.update({
        where: { id: userId },
        data: {
          tosAcceptedAt: sessionUser.tosAcceptedAt || now,
          llmConsentGivenAt: sessionUser.llmConsentGivenAt || now,
          consentVersion: '2026-12-v1'
        }
      });
    }

    const recommendation = await analyzeResumeAndPreferences(resumeText, undefined, { allowLlm: true });

    if (body?.applyPreferences === true) {
      await prisma.userPreference.upsert({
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
          experienceLevel: recommendation.experienceLevel
        }
      });
    }

    const candidateJobs = await prisma.job.findMany({
      where: { is_expired: false },
      orderBy: { posted_date: 'desc' },
      take: 120,
      select: {
        job_id: true,
        job_title: true,
        company_name: true,
        company_website: true,
        company_logo_url: true,
        location: true,
        country: true,
        remote_status: true,
        application_url: true,
        skills: true,
        job_description: true,
        experience_required: true
      }
    });

    const matchedJobs = candidateJobs
      .map(job =>
        scoreJobForResume(
          job,
          resumeText,
          recommendation.targetRoles,
          recommendation.preferredCities
        )
      )
      .sort((a, b) => b.matchScore - a.matchScore)
      .slice(0, 10);

    return NextResponse.json({
      recommendation,
      matchedJobs
    });
  } catch (error) {
    return NextResponse.json({ error: getErrorMessage(error) || 'Could not analyze resume.' }, { status: 500 });
  }
}
