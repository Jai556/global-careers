import { NextRequest, NextResponse } from 'next/server';
import { prisma } from '@/lib/prisma';
import { validateSafeUrl, detectAtsFromUrl, isLoginGatedPortalUrl } from '@/lib/security/urlValidator';
import { requireUserSession } from '@/lib/authGuard';
import { checkRateLimit, createRateLimitHeaders } from '@/lib/rateLimit';
import { getErrorMessage } from '@/lib/errorMessage';

/**
 * GET /api/user/companies
 * Lists ONLY the authenticated user's private target companies.
 */
export async function GET() {
  try {
    const { userId, errorResponse } = await requireUserSession();
    if (errorResponse) return errorResponse;

    const companies = await prisma.targetCompany.findMany({
      where: { userId },
      orderBy: { createdAt: 'desc' }
    });

    return NextResponse.json({ companies });
  } catch (error) {
    return NextResponse.json({ error: getErrorMessage(error) || 'Internal Server Error' }, { status: 500 });
  }
}

/**
 * POST /api/user/companies
 * Adds a custom target company strictly for the authenticated user, with SSRF validation & 30/hr rate limit.
 */
export async function POST(req: NextRequest) {
  try {
    const { userId, errorResponse } = await requireUserSession();
    if (errorResponse) return errorResponse;

    const rate = await checkRateLimit({
      key: `companies:user:${userId}`,
      limit: 30,
      windowMs: 60 * 60 * 1000
    });
    if (!rate.allowed) {
      return NextResponse.json(
        { error: 'Too many companies added right now. Please try again in a little while.' },
        { status: 429, headers: createRateLimitHeaders(rate) }
      );
    }

    const body = await req.json();
    const { companyName, careerUrl, enabled = true } = body || {};

    if (!companyName || !careerUrl) {
      return NextResponse.json({ error: 'Please enter both a company name and career page link.' }, { status: 400 });
    }

    const cleanUrl = String(careerUrl).trim();
    const cleanName = String(companyName).trim();

    const isSafe = await validateSafeUrl(cleanUrl);
    if (!isSafe) {
      return NextResponse.json({
        error: 'Please enter a valid public company career page URL (starting with https:// or http://).'
      }, { status: 400 });
    }

    const atsType = detectAtsFromUrl(cleanUrl);
    const loginGated = isLoginGatedPortalUrl(cleanUrl);
    const effectiveEnabled = loginGated ? false : Boolean(enabled);

    const company = await prisma.targetCompany.upsert({
      where: {
        userId_careerUrl: {
          userId,
          careerUrl: cleanUrl
        }
      },
      update: {
        companyName: cleanName,
        atsType,
        enabled: effectiveEnabled
      },
      create: {
        userId,
        companyName: cleanName,
        careerUrl: cleanUrl,
        atsType,
        enabled: effectiveEnabled
      }
    });

    return NextResponse.json(
      {
        company,
        loginGated,
        warning: loginGated
          ? `${cleanName} requires signing in directly on their website. Saved in Manual mode so you can open and apply in your browser.`
          : null
      },
      { headers: createRateLimitHeaders(rate) }
    );
  } catch (error) {
    return NextResponse.json({ error: getErrorMessage(error) || 'Internal Server Error' }, { status: 500 });
  }
}

/**
 * PATCH /api/user/companies
 * Toggles Auto-Apply (enabled: true) vs Manual Apply Only (enabled: false) for an owned company.
 */
export async function PATCH(req: NextRequest) {
  try {
    const { userId, errorResponse } = await requireUserSession();
    if (errorResponse) return errorResponse;

    const body = await req.json();
    const { id, enabled } = body || {};

    if (!id || typeof enabled !== 'boolean') {
      return NextResponse.json({ error: 'id and boolean enabled are required' }, { status: 400 });
    }

    const updated = await prisma.targetCompany.updateMany({
      where: { id, userId },
      data: { enabled }
    });

    if (updated.count === 0) {
      return NextResponse.json({ error: 'Target company not found' }, { status: 404 });
    }

    return NextResponse.json({ success: true, id, enabled });
  } catch (error) {
    return NextResponse.json({ error: getErrorMessage(error) || 'Internal Server Error' }, { status: 500 });
  }
}

/**
 * DELETE /api/user/companies?id=...
 * Deletes a target company ONLY if owned by the authenticated user.
 */
export async function DELETE(req: NextRequest) {
  try {
    const { userId, errorResponse } = await requireUserSession();
    if (errorResponse) return errorResponse;

    const { searchParams } = new URL(req.url);
    const id = searchParams.get('id');

    if (!id) {
      return NextResponse.json({ error: 'Company ID is required' }, { status: 400 });
    }

    const res = await prisma.targetCompany.deleteMany({
      where: { id, userId }
    });

    if (res.count === 0) {
      return NextResponse.json({ error: 'Target company not found' }, { status: 404 });
    }

    return NextResponse.json({ success: true });
  } catch (error) {
    return NextResponse.json({ error: getErrorMessage(error) || 'Internal Server Error' }, { status: 500 });
  }
}
