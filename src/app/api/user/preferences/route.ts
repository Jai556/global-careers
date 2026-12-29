import { NextRequest, NextResponse } from 'next/server';
import { prisma } from '@/lib/prisma';
import { parsePayThreshold } from '@/lib/compensation';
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
      minStipend,
      openToRelocate,
      alertsEnabled,
      visaOnly
    } = body;

    const salary = parsePayThreshold(minSalary);
    const stipend = parsePayThreshold(minStipend);
    for (const [raw, parsed] of [[minSalary, salary], [minStipend, stipend]]) {
      if (raw !== undefined && raw !== null && parsed === null) {
        return NextResponse.json({ error: 'Pay thresholds must be positive whole rupee amounts.' }, { status: 400 });
      }
    }

    const updated = await prisma.userPreference.upsert({
      where: { userId: sessionUser.id },
      update: {
        targetRoles: Array.isArray(targetRoles) ? targetRoles : undefined,
        preferredCities: Array.isArray(preferredCities) ? preferredCities : undefined,
        workModes: Array.isArray(workModes) ? workModes : undefined,
        experienceLevel: experienceLevel || undefined,
        minSalary: minSalary === undefined ? undefined : salary,
        minStipend: minStipend === undefined ? undefined : stipend,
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
        minSalary: salary,
        minStipend: stipend,
        openToRelocate: openToRelocate !== undefined ? Boolean(openToRelocate) : true,
        alertsEnabled: alertsEnabled !== undefined ? Boolean(alertsEnabled) : false,
        visaOnly: visaOnly !== undefined ? Boolean(visaOnly) : false
      }
    });

    const readinessReport = await refreshAndPersistUserReadiness(sessionUser.id).catch(() => null);

    return NextResponse.json({ preferences: updated, readinessReport });
  } catch (error) {
    console.error('[Preferences] Update failed', error);
    return NextResponse.json({ error: 'Could not save preferences.' }, { status: 500 });
  }
}
