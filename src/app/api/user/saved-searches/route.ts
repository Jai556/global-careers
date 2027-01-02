import { NextRequest, NextResponse } from 'next/server';
import { prisma } from '@/lib/prisma';
import { requireUserSession } from '@/lib/authGuard';
import { buildActiveFilterChips, type JobSearchParams } from '@/lib/jobSearch';
import { emailAlertSender } from '@/lib/alerts/emailSettings';
import { getErrorMessage } from '@/lib/errorMessage';

export const dynamic = 'force-dynamic';

const ALLOWED_FILTER_KEYS = [
  'skill',
  'country',
  'remote',
  'minSalary',
  'minStipend',
  'experience',
  'startup',
  'tech',
  'visa',
  'salaryDisclosed',
  'company',
  'open'
] as const;

function sanitizeQueryParams(raw: unknown): Record<string, string> {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return {};
  const input = raw as Record<string, unknown>;
  const cleaned: Record<string, string> = {};
  for (const key of ALLOWED_FILTER_KEYS) {
    const val = input[key];
    if (typeof val === 'string' && val.trim()) {
      cleaned[key] = val.trim().slice(0, 120);
    }
  }
  return cleaned;
}

function isMissingSavedSearchTable(err: unknown): boolean {
  if (typeof err === 'object' && err !== null && 'code' in err && (err as { code?: unknown }).code === 'P2021') {
    return true;
  }
  return (getErrorMessage(err) || '').includes('SavedSearch');
}

function deriveSearchName(params: Record<string, string>): string {
  const chips = buildActiveFilterChips(params as JobSearchParams);
  if (chips.length === 0) return 'All Open Global Roles';
  return chips.map(c => c.valueLabel).join(' · ').slice(0, 80);
}

/**
 * GET /api/user/saved-searches
 * Lists the authenticated user's saved searches (with strict opt-in alert flags).
 */
export async function GET() {
  const { userId, errorResponse } = await requireUserSession();
  if (errorResponse) return errorResponse;

  try {
    const savedSearches = await prisma.savedSearch.findMany({
      where: { userId },
      orderBy: { createdAt: 'desc' },
      take: 25
    });
    return NextResponse.json({ savedSearches, persisted: true, emailAlerts: Boolean(emailAlertSender()) });
  } catch (err) {
    if (isMissingSavedSearchTable(err)) {
      return NextResponse.json({ savedSearches: [], persisted: false });
    }
    return NextResponse.json(
      { error: getErrorMessage(err) || 'Failed to load saved searches' },
      { status: 500 }
    );
  }
}

/** Same filters in any order count as the same search. */
const searchKey = (params: unknown) =>
  JSON.stringify(Object.entries((params ?? {}) as Record<string, unknown>).sort(([a], [b]) => a.localeCompare(b)));

/**
 * POST /api/user/saved-searches
 * Saves a search query for the signed-in user. Alerts remain strictly OFF unless explicitly opted in.
 */
export async function POST(req: NextRequest) {
  const { userId, errorResponse } = await requireUserSession();
  if (errorResponse) return errorResponse;

  try {
    const body = await req.json().catch(() => ({}));
    const queryParams = sanitizeQueryParams(body?.queryParams);
    const customName = typeof body?.name === 'string' ? body.name.trim().slice(0, 80) : '';
    const name = customName || deriveSearchName(queryParams);
    // Strict opt-in: never enable notifications unless user explicitly requests true
    const alertsEnabled = body?.alertsEnabled === true;

    const existing = await prisma.savedSearch.findMany({ where: { userId } });
    const sameKey = searchKey(queryParams);
    const duplicate = existing.find(search => searchKey(search.queryParams) === sameKey);
    if (duplicate) {
      return NextResponse.json({ savedSearch: duplicate, persisted: true });
    }
    if (existing.length >= 25) {
      return NextResponse.json(
        { error: 'Maximum of 25 saved searches reached. Remove an older saved search first.' },
        { status: 400 }
      );
    }

    const savedSearch = await prisma.savedSearch.create({
      data: {
        userId,
        name,
        queryParams,
        alertsEnabled
      }
    });

    return NextResponse.json({ savedSearch, persisted: true }, { status: 201 });
  } catch (err) {
    if (isMissingSavedSearchTable(err)) {
      return NextResponse.json({ savedSearch: null, persisted: false }, { status: 200 });
    }
    return NextResponse.json(
      { error: getErrorMessage(err) || 'Failed to save search' },
      { status: 500 }
    );
  }
}

/**
 * PATCH /api/user/saved-searches
 * Updates saved search name or explicit opt-in alert status (ownership-enforced).
 */
export async function PATCH(req: NextRequest) {
  const { userId, errorResponse } = await requireUserSession();
  if (errorResponse) return errorResponse;

  try {
    const body = await req.json().catch(() => ({}));
    const id = typeof body?.id === 'string' ? body.id.trim() : '';
    if (!id) {
      return NextResponse.json({ error: 'Saved search ID is required' }, { status: 400 });
    }

    const existing = await prisma.savedSearch.findFirst({ where: { id, userId } });
    if (!existing) {
      return NextResponse.json({ error: 'Saved search not found' }, { status: 404 });
    }

    const nextName =
      typeof body?.name === 'string' && body.name.trim()
        ? body.name.trim().slice(0, 80)
        : existing.name;
    const nextAlerts =
      typeof body?.alertsEnabled === 'boolean' ? body.alertsEnabled : existing.alertsEnabled;

    const updated = await prisma.savedSearch.update({
      where: { id },
      data: { name: nextName, alertsEnabled: nextAlerts }
    });

    return NextResponse.json({ savedSearch: updated });
  } catch (err) {
    if (isMissingSavedSearchTable(err)) {
      return NextResponse.json({ error: 'Saved search storage unavailable' }, { status: 503 });
    }
    return NextResponse.json(
      { error: getErrorMessage(err) || 'Failed to update saved search' },
      { status: 500 }
    );
  }
}

/**
 * DELETE /api/user/saved-searches?id=...
 */
export async function DELETE(req: NextRequest) {
  const { userId, errorResponse } = await requireUserSession();
  if (errorResponse) return errorResponse;

  try {
    const body = await req.json().catch(() => ({}));
    const id =
      (req.nextUrl.searchParams.get('id') || (typeof body?.id === 'string' ? body.id : '')).trim();
    if (!id) {
      return NextResponse.json({ error: 'Saved search ID is required' }, { status: 400 });
    }

    const deleted = await prisma.savedSearch.deleteMany({
      where: { id, userId }
    });

    if (deleted.count === 0) {
      return NextResponse.json({ error: 'Saved search not found' }, { status: 404 });
    }

    return NextResponse.json({ deleted: true, id });
  } catch (err) {
    if (isMissingSavedSearchTable(err)) {
      return NextResponse.json({ error: 'Saved search storage unavailable' }, { status: 503 });
    }
    return NextResponse.json(
      { error: getErrorMessage(err) || 'Failed to delete saved search' },
      { status: 500 }
    );
  }
}
