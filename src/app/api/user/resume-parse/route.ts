import { NextRequest, NextResponse } from 'next/server';
import { prisma } from '@/lib/prisma';
import { parseResumeBuffer } from '@/lib/resume/parseResume';
import { requireSessionUser } from '@/lib/auth/getAuthenticatedUser';

export const dynamic = 'force-dynamic';

/**
 * POST /api/user/resume-parse
 * Parses the authenticated user's PDF resume privately, stores extracted resume details,
 * and enforces Login Email vs Resume Email matching/locking rules.
 */
export async function POST(req: NextRequest) {
  try {
    const { user: sessionUser, errorResponse } = await requireSessionUser();
    if (errorResponse || !sessionUser) return errorResponse!;

    const formData = await req.formData();
    const file = formData.get('resume') as File | null;

    if (!file) {
      return NextResponse.json({ error: 'No resume file provided. Form field must be "resume"' }, { status: 400 });
    }

    if (file.size > 10 * 1024 * 1024) {
      return NextResponse.json({ error: 'Resume file size exceeds 10MB limit' }, { status: 413 });
    }

    const buffer = Buffer.from(await file.arrayBuffer());
    const parsedData = await parseResumeBuffer(buffer);

    const loginEmail = sessionUser.email.toLowerCase().trim();
    const resumeEmail = parsedData.email ? parsedData.email.toLowerCase().trim() : null;

    let emailDecision: {
      status: 'locked' | 'matched_auto_locked' | 'selection_required';
      loginEmail: string;
      resumeEmail: string | null;
      applicationEmail: string;
      locked: boolean;
    };

    const updateData: any = {
      resumeEmail,
      resumeParsedText: parsedData.rawText ? parsedData.rawText.slice(0, 20000) : sessionUser.resumeParsedText
    };

    if (sessionUser.applicationEmailLocked && sessionUser.applicationEmail) {
      // Respect user's existing manual lock — never silently overwrite until user unlocks manually
      emailDecision = {
        status: 'locked',
        loginEmail,
        resumeEmail,
        applicationEmail: sessionUser.applicationEmail,
        locked: true
      };
    } else if (!resumeEmail || resumeEmail === loginEmail) {
      // Both match or resume omitted an email: automatically use login email and lock it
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
      // Emails differ and user hasn't locked a selection yet: prompt user to select & lock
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
      where: { id: sessionUser.id },
      data: updateData
    });

    return NextResponse.json({
      success: true,
      data: parsedData,
      emailDecision
    });
  } catch (error: any) {
    console.error('[Resume Parse API Error]:', error);
    return NextResponse.json({ error: error.message || 'Failed to parse resume document' }, { status: 500 });
  }
}
