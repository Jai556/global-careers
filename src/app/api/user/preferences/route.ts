import { NextRequest, NextResponse } from 'next/server';
import { prisma } from '@/lib/prisma';
import { requireUserSession } from '@/lib/authGuard';
import { refreshAndPersistUserReadiness } from '@/lib/resume/saveReadinessSnapshot';

/**
 * PUT /api/user/preferences
 * Updates ONLY the authenticated user's own job search preferences.
 */
export async function PUT(req: NextRequest) {
  try {
    const { user: sessionUser, errorResponse } = await requireUserSession();
    if (errorResponse || !sessionUser) return errorResponse!;

    const body = await req.json();
    const {
      targetRoles,
      preferredCities,
      workModes,
      experienceLevel,
      minSalary,
      openToRelocate,
      alertsEnabled,
      visaOnly
    } = body;

    const updated = await prisma.userPreference.upsert({
      where: { userId: sessionUser.id },
      update: {
        targetRoles: Array.isArray(targetRoles) ? targetRoles : undefined,
        preferredCities: Array.isArray(preferredCities) ? preferredCities : undefined,
        workModes: Array.isArray(workModes) ? workModes : undefined,
        experienceLevel: experienceLevel || undefined,
        minSalary: minSalary !== undefined && minSalary !== null ? Number(minSalary) : undefined,
        openToRelocate: openToRelocate !== undefined ? Boolean(openToRelocate) : undefined,
        alertsEnabled: alertsEnabled !== undefined ? Boolean(alertsEnabled) : undefined,
        visaOnly: visaOnly !== undefined ? Boolean(visaOnly) : undefined
      },
      create: {
        userId: sessionUser.id,
        targetRoles: Array.isArray(targetRoles) ? targetRoles : ['Software Engineer'],
        preferredCities: Array.isArray(preferredCities) ? preferredCities : [],
        workModes: Array.isArray(workModes) ? workModes : ['remote', 'onsite', 'hybrid'],
        experienceLevel: experienceLevel || 'entry',
        minSalary: minSalary ? Number(minSalary) : null,
        openToRelocate: openToRelocate !== undefined ? Boolean(openToRelocate) : true,
        alertsEnabled: alertsEnabled !== undefined ? Boolean(alertsEnabled) : true,
        visaOnly: visaOnly !== undefined ? Boolean(visaOnly) : false
      }
    });

    const readinessReport = await refreshAndPersistUserReadiness(sessionUser.id).catch(() => null);

    return NextResponse.json({ preferences: updated, readinessReport });
  } catch (error: any) {
    return NextResponse.json({ error: error.message }, { status: 500 });
  }
}
