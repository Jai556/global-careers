import { NextRequest, NextResponse } from 'next/server';
import { prisma } from '@/lib/prisma';
import { validateSafeUrl, detectAtsFromUrl } from '@/lib/security/urlValidator';
import { requireSessionUser } from '@/lib/auth/getAuthenticatedUser';

/**
 * GET /api/user/companies
 * Lists ONLY the authenticated user's private target companies.
 */
export async function GET() {
  try {
    const { user: sessionUser, errorResponse } = await requireSessionUser();
    if (errorResponse || !sessionUser) return errorResponse!;

    const companies = await prisma.targetCompany.findMany({
      where: { userId: sessionUser.id },
      orderBy: { createdAt: 'desc' }
    });

    return NextResponse.json({ companies });
  } catch (error: any) {
    return NextResponse.json({ error: error.message }, { status: 500 });
  }
}

/**
 * POST /api/user/companies
 * Adds a custom target company strictly for the authenticated user, with SSRF validation.
 */
export async function POST(req: NextRequest) {
  try {
    const { user: sessionUser, errorResponse } = await requireSessionUser();
    if (errorResponse || !sessionUser) return errorResponse!;

    const body = await req.json();
    const { companyName, careerUrl, enabled = true } = body;

    if (!companyName || !careerUrl) {
      return NextResponse.json({ error: 'companyName and careerUrl are required' }, { status: 400 });
    }

    const cleanUrl = careerUrl.trim();
    const cleanName = companyName.trim();

    const isSafe = await validateSafeUrl(cleanUrl);
    if (!isSafe) {
      return NextResponse.json({
        error: 'Invalid or restricted career URL. Internal, private, or loopback IP addresses cannot be added.'
      }, { status: 400 });
    }

    const atsType = detectAtsFromUrl(cleanUrl);

    const company = await prisma.targetCompany.upsert({
      where: {
        userId_careerUrl: {
          userId: sessionUser.id,
          careerUrl: cleanUrl
        }
      },
      update: {
        companyName: cleanName,
        atsType,
        enabled: Boolean(enabled)
      },
      create: {
        userId: sessionUser.id,
        companyName: cleanName,
        careerUrl: cleanUrl,
        atsType,
        enabled: Boolean(enabled)
      }
    });

    return NextResponse.json({ company });
  } catch (error: any) {
    return NextResponse.json({ error: error.message }, { status: 500 });
  }
}

/**
 * PATCH /api/user/companies
 * Toggles Auto-Apply (enabled: true) vs Manual Apply Only (enabled: false) for an owned company.
 */
export async function PATCH(req: NextRequest) {
  try {
    const { user: sessionUser, errorResponse } = await requireSessionUser();
    if (errorResponse || !sessionUser) return errorResponse!;

    const body = await req.json();
    const { id, enabled } = body;

    if (!id || typeof enabled !== 'boolean') {
      return NextResponse.json({ error: 'id and boolean enabled are required' }, { status: 400 });
    }

    const updated = await prisma.targetCompany.updateMany({
      where: { id, userId: sessionUser.id },
      data: { enabled }
    });

    if (updated.count === 0) {
      return NextResponse.json({ error: 'Target company not found' }, { status: 404 });
    }

    return NextResponse.json({ success: true, id, enabled });
  } catch (error: any) {
    return NextResponse.json({ error: error.message }, { status: 500 });
  }
}

/**
 * DELETE /api/user/companies?id=...
 * Deletes a target company ONLY if owned by the authenticated user.
 */
export async function DELETE(req: NextRequest) {
  try {
    const { user: sessionUser, errorResponse } = await requireSessionUser();
    if (errorResponse || !sessionUser) return errorResponse!;

    const { searchParams } = new URL(req.url);
    const id = searchParams.get('id');

    if (!id) {
      return NextResponse.json({ error: 'Company ID is required' }, { status: 400 });
    }

    const res = await prisma.targetCompany.deleteMany({
      where: { id, userId: sessionUser.id }
    });

    if (res.count === 0) {
      return NextResponse.json({ error: 'Target company not found' }, { status: 404 });
    }

    return NextResponse.json({ success: true });
  } catch (error: any) {
    return NextResponse.json({ error: error.message }, { status: 500 });
  }
}
