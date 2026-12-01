import { NextRequest, NextResponse } from 'next/server';
import { prisma } from '@/lib/prisma';
import { requireSessionUser } from '@/lib/auth/getAuthenticatedUser';

/**
 * PUT /api/user/preferences
 * Updates ONLY the authenticated user's own job search preferences.
 */
export async function PUT(req: NextRequest) {
  try {
    const { user: sessionUser, errorResponse } = await requireSessionUser();
    if (errorResponse || !sessionUser) return errorResponse!;

    const body = await req.json();
    const { targetRoles, preferredCities, workModes, experienceLevel, minSalary, openToRelocate } = body;

    const updated = await prisma.userPreference.upsert({
      where: { userId: sessionUser.id },
      update: {
        targetRoles: Array.isArray(targetRoles) ? targetRoles : undefined,
        preferredCities: Array.isArray(preferredCities) ? preferredCities : undefined,
        workModes: Array.isArray(workModes) ? workModes : undefined,
        experienceLevel: experienceLevel || undefined,
        minSalary: minSalary !== undefined && minSalary !== null ? Number(minSalary) : undefined,
        openToRelocate: openToRelocate !== undefined ? Boolean(openToRelocate) : undefined
      },
      create: {
        userId: sessionUser.id,
        targetRoles: Array.isArray(targetRoles) ? targetRoles : ['Software Engineer'],
        preferredCities: Array.isArray(preferredCities) ? preferredCities : [],
        workModes: Array.isArray(workModes) ? workModes : ['remote', 'onsite', 'hybrid'],
        experienceLevel: experienceLevel || 'entry',
        minSalary: minSalary ? Number(minSalary) : null,
        openToRelocate: openToRelocate !== undefined ? Boolean(openToRelocate) : true
      }
    });

    return NextResponse.json({ preferences: updated });
  } catch (error: any) {
    return NextResponse.json({ error: error.message }, { status: 500 });
  }
}
