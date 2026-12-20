import { NextRequest, NextResponse } from 'next/server';
import { prisma } from '@/lib/prisma';
import { requireUserSession } from '@/lib/authGuard';
import { sanitizeUserForClient } from '@/lib/auth/getAuthenticatedUser';
import { computeFingerprint, isAdminEmail } from '@/lib/security';
import { refreshAndPersistUserReadiness } from '@/lib/resume/saveReadinessSnapshot';
import { getErrorMessage } from '@/lib/errorMessage';
import type { ResumeReadinessReport } from '@/lib/resume/readinessAudit';

/**
 * GET /api/user/profile
 * Strictly fetches the authenticated Google session user's own private profile.
 */
export async function GET() {
  try {
    const { user: sessionUser, errorResponse } = await requireUserSession();
    if (errorResponse || !sessionUser) return errorResponse!;

    const user = await prisma.user.findUnique({
      where: { id: sessionUser.id },
      include: {
        preferences: true,
        targetCompanies: {
          orderBy: { createdAt: 'desc' }
        },
        applications: {
          orderBy: { appliedAt: 'desc' },
          take: 30
        }
      }
    });

    let readinessReport: ResumeReadinessReport | null = null;
    if (user?.readinessReportJson) {
      try {
        readinessReport = JSON.parse(user.readinessReportJson);
      } catch {
        readinessReport = null;
      }
    } else if (user?.resumeParsedText) {
      readinessReport = await refreshAndPersistUserReadiness(sessionUser.id).catch(() => null);
    }

    return NextResponse.json({
      user: sanitizeUserForClient(user),
      readinessReport,
      isAdmin: isAdminEmail(sessionUser.email)
    });
  } catch (error) {
    return NextResponse.json({ error: getErrorMessage(error) || 'Internal Server Error' }, { status: 500 });
  }
}

/**
 * POST /api/user/profile
 * Updates ONLY the authenticated user's own profile, anti-abuse fingerprint,
 * and explicit application email lock settings.
 */
export async function POST(req: NextRequest) {
  try {
    const { user: sessionUser, errorResponse } = await requireUserSession();
    if (errorResponse || !sessionUser) return errorResponse!;

    const body = await req.json();
    const {
      name,
      phone,
      linkedin,
      github,
      collegeName,
      degreeBranch,
      graduationYear,
      resumeUrl,
      resumeParsedText,
      applicationEmailAction,
      selectedApplicationEmail
    } = body;

    // Handle explicit application email unlock/lock action
    if (applicationEmailAction === 'unlock') {
      const unlocked = await prisma.user.update({
        where: { id: sessionUser.id },
        data: { applicationEmailLocked: false },
        include: { preferences: true, targetCompanies: true }
      });
      return NextResponse.json({ user: sanitizeUserForClient(unlocked) });
    }

    if (applicationEmailAction === 'lock' && typeof selectedApplicationEmail === 'string') {
      const cleanAppEmail = selectedApplicationEmail.trim().toLowerCase();
      if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(cleanAppEmail)) {
        return NextResponse.json({ error: 'Please provide a valid application email address.' }, { status: 400 });
      }

      const lockedUser = await prisma.user.update({
        where: { id: sessionUser.id },
        data: {
          applicationEmail: cleanAppEmail,
          applicationEmailLocked: true
        },
        include: { preferences: true, targetCompanies: true }
      });
      return NextResponse.json({ user: sanitizeUserForClient(lockedUser) });
    }

    const nextPhone = phone !== undefined ? phone : sessionUser.phone;
    const nextLinkedin = linkedin !== undefined ? linkedin : sessionUser.linkedin;
    const fingerprint = computeFingerprint(nextPhone, nextLinkedin);

    if (fingerprint) {
      const existingConflict = await prisma.user.findFirst({
        where: {
          fingerprintHash: fingerprint,
          id: { not: sessionUser.id }
        }
      });

      if (existingConflict) {
        return NextResponse.json({
          error: 'This phone number or LinkedIn profile is already registered to another account. Multi-account quota rotation is not permitted.'
        }, { status: 409 });
      }
    }

    const normalizedGithub =
      typeof github === 'string'
        ? github.trim()
          ? /^https?:\/\//i.test(github.trim())
            ? github.trim()
            : `https://${github.trim().replace(/^\/+/, '')}`
          : null
        : undefined;

    const parsedGradYear =
      graduationYear === null || graduationYear === ''
        ? null
        : graduationYear !== undefined
        ? Number.isFinite(Number(graduationYear))
          ? Math.min(2035, Math.max(1990, Number(graduationYear)))
          : undefined
        : undefined;

    await prisma.user.update({
      where: { id: sessionUser.id },
      data: {
        name: name !== undefined ? name : undefined,
        phone: phone !== undefined ? phone : undefined,
        linkedin: linkedin !== undefined ? linkedin : undefined,
        github: normalizedGithub,
        collegeName: typeof collegeName === 'string' ? collegeName.trim() || null : undefined,
        degreeBranch: typeof degreeBranch === 'string' ? degreeBranch.trim() || null : undefined,
        graduationYear: parsedGradYear,
        fingerprintHash: fingerprint,
        resumeUrl: resumeUrl !== undefined ? resumeUrl : undefined,
        resumeParsedText: resumeParsedText !== undefined ? resumeParsedText : undefined
      }
    });

    const readinessReport = await refreshAndPersistUserReadiness(sessionUser.id).catch(() => null);
    const user = await prisma.user.findUnique({
      where: { id: sessionUser.id },
      include: {
        preferences: true,
        targetCompanies: {
          orderBy: { createdAt: 'desc' }
        }
      }
    });

    return NextResponse.json({ user: sanitizeUserForClient(user), readinessReport });
  } catch (error) {
    return NextResponse.json({ error: getErrorMessage(error) || 'Internal Server Error' }, { status: 500 });
  }
}
