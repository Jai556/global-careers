import { NextRequest, NextResponse } from 'next/server';
import { prisma } from '@/lib/prisma';
import { parseResumeBuffer } from '@/lib/resume/parseResume';
import { analyzeResumeAndPreferences, scoreJobForResume, type MatchedJobRecommendation } from '@/lib/resume/analyzeResume';
import type { Prisma } from '@prisma/client';
import { refreshAndPersistUserReadiness } from '@/lib/resume/saveReadinessSnapshot';
import { requireUserSession } from '@/lib/authGuard';
import { checkRateLimit, createRateLimitHeaders } from '@/lib/rateLimit';
import { uploadResumePdfToR2, isR2Configured } from '@/lib/r2';
import { computeFingerprint } from '@/lib/security';
import type { S3Client } from '@aws-sdk/client-s3';
import { getErrorMessage } from '@/lib/errorMessage';

export const MAX_RESUME_BYTES = 5 * 1024 * 1024; // 5 MB

export function isValidPdfBuffer(buffer: Buffer): boolean {
  if (!buffer || buffer.byteLength < 5) return false;
  return buffer.subarray(0, 5).toString('ascii') === '%PDF-';
}

export async function handleUserResumeUpload(
  req: NextRequest,
  deps?: { r2Client?: Pick<S3Client, 'send'> }
): Promise<NextResponse> {
  try {
    const { userId, user: sessionUser, errorResponse } = await requireUserSession();
    if (errorResponse || !sessionUser) return errorResponse!;

    const rateResult = await checkRateLimit({
      key: `resume_upload:user:${userId}`,
      limit: 10,
      windowMs: 3600 * 1000
    });
    if (!rateResult.allowed) {
      return NextResponse.json(
        { error: 'Too many resume uploads. Maximum 10 uploads per hour.' },
        { status: 429, headers: createRateLimitHeaders(rateResult) }
      );
    }

    const formData = await req.formData();
    const allResumes = formData.getAll('resume');
    const allFiles = formData.getAll('file');
    const submittedEntries = allResumes.length > 0 ? allResumes : allFiles;

    if (submittedEntries.length === 0) {
      return NextResponse.json(
        { error: 'No PDF resume provided. Upload a single .pdf file.' },
        { status: 400 }
      );
    }

    if (submittedEntries.length > 1) {
      return NextResponse.json(
        { error: 'Only a single PDF resume may be uploaded at once.' },
        { status: 400 }
      );
    }

    const entry = submittedEntries[0];
    if (!(entry instanceof File)) {
      return NextResponse.json({ error: 'Invalid upload payload.' }, { status: 400 });
    }

    if (entry.size > MAX_RESUME_BYTES) {
      return NextResponse.json(
        { error: 'Resume PDF exceeds maximum 5 MB limit.' },
        { status: 413 }
      );
    }

    const fileName = (entry.name || '').toLowerCase();
    const mimeType = (entry.type || '').toLowerCase();

    if (mimeType && mimeType !== 'application/pdf') {
      return NextResponse.json(
        { error: `Invalid MIME type "${mimeType}". Only application/pdf is accepted.` },
        { status: 400 }
      );
    }

    if (fileName && !fileName.endsWith('.pdf')) {
      return NextResponse.json(
        { error: 'Invalid file extension. Only .pdf files are allowed.' },
        { status: 400 }
      );
    }

    const buffer = Buffer.from(await entry.arrayBuffer());
    if (buffer.byteLength > MAX_RESUME_BYTES) {
      return NextResponse.json(
        { error: 'Resume PDF exceeds maximum 5 MB limit.' },
        { status: 413 }
      );
    }

    if (!isValidPdfBuffer(buffer)) {
      return NextResponse.json(
        { error: 'Invalid PDF file header. Expected a genuine PDF document (%PDF-).' },
        { status: 400 }
      );
    }

    let r2ResumeKey: string | null = sessionUser.resumeUrl || null;
    let r2Warning: string | null = null;
    if (deps?.r2Client) {
      r2ResumeKey = await uploadResumePdfToR2(userId, buffer, deps.r2Client);
    } else if (isR2Configured()) {
      try {
        r2ResumeKey = await uploadResumePdfToR2(userId, buffer);
      } catch (r2Err) {
        console.error('[Resume R2 Storage Warning]:', getErrorMessage(r2Err) || r2Err);
        r2Warning = 'Your resume was parsed and saved, though cloud PDF backup is temporarily unavailable.';
      }
    }

    const parsedData = await parseResumeBuffer(buffer);
    const recommendation = await analyzeResumeAndPreferences(parsedData.rawText, parsedData, {
      allowLlm: true
    });

    const loginEmail = sessionUser.email.toLowerCase().trim();
    const resumeEmail = parsedData.email ? parsedData.email.toLowerCase().trim() : null;

    let emailDecision: {
      status: 'locked' | 'matched_auto_locked' | 'selection_required';
      loginEmail: string;
      resumeEmail: string | null;
      applicationEmail: string;
      locked: boolean;
    };

    const nextName = parsedData.name || sessionUser.name || null;
    const nextPhone = parsedData.phone || sessionUser.phone || null;
    const nextLinkedin = parsedData.linkedin || sessionUser.linkedin || null;
    const nextGithub = parsedData.github || sessionUser.github || null;

    let safeFingerprint: string | null | undefined = undefined;
    try {
      const candidateFingerprint = computeFingerprint(nextPhone, nextLinkedin);
      if (candidateFingerprint) {
        const conflict = await prisma.user.findFirst({
          where: { fingerprintHash: candidateFingerprint, id: { not: userId } },
          select: { id: true }
        });
        if (!conflict) {
          safeFingerprint = candidateFingerprint;
        }
      }
    } catch {
      // Do not fail upload if FINGERPRINT_PEPPER is absent in preview environments
    }

    const now = new Date();
    const updateData: Prisma.UserUpdateInput & { resumeParsedText: string | null } = {
      name: nextName,
      phone: nextPhone,
      linkedin: nextLinkedin,
      github: nextGithub,
      ...(safeFingerprint !== undefined ? { fingerprintHash: safeFingerprint } : {}),
      ...(sessionUser.tosAcceptedAt ? {} : { tosAcceptedAt: now }),
      ...(sessionUser.llmConsentGivenAt ? {} : { llmConsentGivenAt: now }),
      resumeEmail,
      resumeUrl: r2ResumeKey,
      resumeParsedText: parsedData.rawText
        ? parsedData.rawText.slice(0, 20000)
        : sessionUser.resumeParsedText
    };

    if (sessionUser.applicationEmailLocked && sessionUser.applicationEmail) {
      emailDecision = {
        status: 'locked',
        loginEmail,
        resumeEmail,
        applicationEmail: sessionUser.applicationEmail,
        locked: true
      };
    } else if (!resumeEmail || resumeEmail === loginEmail) {
      updateData.applicationEmail = loginEmail;
      updateData.applicationEmailLocked = true;
      emailDecision = {
        status: 'matched_auto_locked',
        loginEmail,
        resumeEmail,
        applicationEmail: loginEmail,
        locked: true
      };
    } else {
      updateData.applicationEmailLocked = false;
      emailDecision = {
        status: 'selection_required',
        loginEmail,
        resumeEmail,
        applicationEmail: sessionUser.applicationEmail || loginEmail,
        locked: false
      };
    }

    await prisma.user.update({
      where: { id: userId },
      data: updateData
    });

    // Auto-fill and persist job preferences from resume extraction / AI recommendation
    const savedPrefs = await prisma.userPreference.upsert({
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

    const readinessReport = await refreshAndPersistUserReadiness(userId).catch(() => null);

    // Fetch top active matching jobs to display immediately
    let matchedJobs: MatchedJobRecommendation[] = [];
    if (parsedData.rawText.trim()) {
      const candidateJobs = await prisma.job.findMany({
        where: { is_expired: false },
        orderBy: { posted_date: 'desc' },
        take: 100,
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

      matchedJobs = candidateJobs
        .map(j =>
          scoreJobForResume(
            j,
            parsedData.rawText,
            recommendation.targetRoles,
            recommendation.preferredCities
          )
        )
        .sort((a, b) => b.matchScore - a.matchScore)
        .slice(0, 8);
    }

    return NextResponse.json(
      {
        success: true,
        resumeUrl: r2ResumeKey,
        resumeParsedText: updateData.resumeParsedText || '',
        data: {
          ...parsedData,
          name: nextName,
          phone: nextPhone,
          linkedin: nextLinkedin,
          github: nextGithub
        },
        preferences: savedPrefs,
        recommendation,
        readinessReport,
        matchedJobs,
        emailDecision,
        warning: r2Warning
      },
      { headers: createRateLimitHeaders(rateResult) }
    );
  } catch (error) {
    console.error('[Resume Upload Error]:', error);
    return NextResponse.json(
      { error: getErrorMessage(error) || 'Failed to process PDF resume' },
      { status: 500 }
    );
  }
}
