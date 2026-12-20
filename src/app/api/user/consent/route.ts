import { NextRequest, NextResponse } from 'next/server';
import { prisma } from '@/lib/prisma';
import { requireUserSession } from '@/lib/authGuard';
import { getErrorMessage } from '@/lib/errorMessage';
import type { Prisma } from '@prisma/client';

const CURRENT_CONSENT_VERSION = '2026-12-v1';

/**
 * GET /api/user/consent
 * Returns unbundled ToS, LLM, and Automation consent timestamps for the authenticated user.
 */
export async function GET() {
  try {
    const { user: sessionUser, errorResponse } = await requireUserSession();
    if (errorResponse || !sessionUser) return errorResponse!;

    return NextResponse.json({
      tosAcceptedAt: sessionUser.tosAcceptedAt,
      llmConsentGivenAt: sessionUser.llmConsentGivenAt,
      automationConsentGivenAt: sessionUser.automationConsentGivenAt,
      consentVersion: sessionUser.consentVersion || CURRENT_CONSENT_VERSION
    });
  } catch (error) {
    return NextResponse.json({ error: getErrorMessage(error) || 'Internal Server Error' }, { status: 500 });
  }
}

/**
 * PUT /api/user/consent
 * Grants or withdraws unbundled DPDP/GDPR consents independently.
 * Withdrawing automationConsent immediately revokes/nulls runnerApiKeyHash.
 */
export async function PUT(req: NextRequest) {
  try {
    const { userId, errorResponse } = await requireUserSession();
    if (errorResponse) return errorResponse;

    const body = await req.json();
    const { acceptTos, llmConsent, automationConsent, consentVersion } = body || {};

    const updateData: Prisma.UserUpdateInput = {};
    const now = new Date();

    if (typeof acceptTos === 'boolean') {
      updateData.tosAcceptedAt = acceptTos ? now : null;
    }
    if (typeof llmConsent === 'boolean') {
      updateData.llmConsentGivenAt = llmConsent ? now : null;
    }
    if (typeof automationConsent === 'boolean') {
      updateData.automationConsentGivenAt = automationConsent ? now : null;
      if (!automationConsent) {
        updateData.runnerApiKeyHash = null;
      }
    }

    updateData.consentVersion =
      typeof consentVersion === 'string' && consentVersion.trim()
        ? consentVersion.trim().slice(0, 32)
        : CURRENT_CONSENT_VERSION;

    const updated = await prisma.user.update({
      where: { id: userId },
      data: updateData,
      select: {
        tosAcceptedAt: true,
        llmConsentGivenAt: true,
        automationConsentGivenAt: true,
        consentVersion: true,
        runnerApiKeyHash: true
      }
    });

    return NextResponse.json({
      tosAcceptedAt: updated.tosAcceptedAt,
      llmConsentGivenAt: updated.llmConsentGivenAt,
      automationConsentGivenAt: updated.automationConsentGivenAt,
      consentVersion: updated.consentVersion,
      hasRunnerToken: Boolean(updated.runnerApiKeyHash)
    });
  } catch (error) {
    return NextResponse.json({ error: getErrorMessage(error) || 'Internal Server Error' }, { status: 500 });
  }
}
