import { NextRequest, NextResponse } from 'next/server';
import crypto from 'crypto';
import { prisma } from '@/lib/prisma';
import { requireSessionUser, sanitizeUserForClient } from '@/lib/auth/getAuthenticatedUser';

/**
 * Computes sha256 fingerprint from phone number and LinkedIn profile URL
 * to enforce "One Account per Person" and prevent multi-account quota abuse.
 */
function computeFingerprint(phone?: string | null, linkedin?: string | null): string | null {
  const cleanPhone = (phone || '').replace(/[^0-9]/g, '');
  const cleanLinkedin = (linkedin || '').toLowerCase().trim().replace(/^https?:\/\/(www\.)?linkedin\.com\/(in\/)?/, '').replace(/\/$/, '');

  if (!cleanPhone && !cleanLinkedin) return null;

  return crypto
    .createHash('sha256')
    .update(`${cleanPhone}|${cleanLinkedin}`)
    .digest('hex');
}

/**
 * GET /api/user/profile
 * Strictly fetches the authenticated Google session user's own private profile.
 */
export async function GET() {
  try {
    const { user: sessionUser, errorResponse } = await requireSessionUser();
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

    return NextResponse.json({ user: sanitizeUserForClient(user) });
  } catch (error: any) {
    return NextResponse.json({ error: error.message }, { status: 500 });
  }
}

/**
 * POST /api/user/profile
 * Updates ONLY the authenticated user's own profile, anti-abuse fingerprint,
 * and explicit application email lock settings.
 */
export async function POST(req: NextRequest) {
  try {
    const { user: sessionUser, errorResponse } = await requireSessionUser();
    if (errorResponse || !sessionUser) return errorResponse!;

    const body = await req.json();
    const {
      name,
      phone,
      linkedin,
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

    const user = await prisma.user.update({
      where: { id: sessionUser.id },
      data: {
        name: name !== undefined ? name : undefined,
        phone: phone !== undefined ? phone : undefined,
        linkedin: linkedin !== undefined ? linkedin : undefined,
        fingerprintHash: fingerprint,
        resumeUrl: resumeUrl !== undefined ? resumeUrl : undefined,
        resumeParsedText: resumeParsedText !== undefined ? resumeParsedText : undefined
      },
      include: {
        preferences: true,
        targetCompanies: {
          orderBy: { createdAt: 'desc' }
        }
      }
    });

    return NextResponse.json({ user: sanitizeUserForClient(user) });
  } catch (error: any) {
    return NextResponse.json({ error: error.message }, { status: 500 });
  }
}
