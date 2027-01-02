import { beforeEach, describe, expect, it, vi } from 'vitest';
import { NextRequest } from 'next/server';

const state = vi.hoisted(() => ({
  userId: 'user-a',
  isAdmin: false,
  savedSearches: [] as Array<{
    id: string;
    userId: string;
    name: string;
    queryParams: Record<string, string>;
    alertsEnabled: boolean;
    createdAt: Date;
    updatedAt: Date;
  }>,
  funnel: new Map<string, number>()
}));

vi.mock('@/lib/authGuard', () => ({
  requireUserSession: async () => ({ userId: state.userId, errorResponse: null }),
  requireAdminSession: async () =>
    state.isAdmin
      ? { userId: state.userId, errorResponse: null }
      : { userId: null, errorResponse: Response.json({ error: 'Forbidden' }, { status: 403 }) }
}));

vi.mock('@/lib/prisma', () => ({
  prisma: {
    savedSearch: {
      findMany: async ({ where }: { where: { userId: string } }) =>
        state.savedSearches.filter(s => s.userId === where.userId),
      count: async ({ where }: { where: { userId: string } }) =>
        state.savedSearches.filter(s => s.userId === where.userId).length,
      create: async ({ data }: { data: { userId: string; name: string; queryParams: Record<string, string>; alertsEnabled: boolean } }) => {
        const created = {
          id: `ss-${state.savedSearches.length + 1}`,
          userId: data.userId,
          name: data.name,
          queryParams: data.queryParams,
          alertsEnabled: data.alertsEnabled,
          createdAt: new Date('2026-12-22T00:00:00Z'),
          updatedAt: new Date('2026-12-22T00:00:00Z')
        };
        state.savedSearches.push(created);
        return created;
      },
      findFirst: async ({ where }: { where: { id: string; userId: string } }) =>
        state.savedSearches.find(s => s.id === where.id && s.userId === where.userId) || null,
      update: async ({ where, data }: { where: { id: string }; data: { name: string; alertsEnabled: boolean } }) => {
        const row = state.savedSearches.find(s => s.id === where.id);
        if (!row) throw new Error('Not found');
        row.name = data.name;
        row.alertsEnabled = data.alertsEnabled;
        row.updatedAt = new Date('2026-12-22T01:00:00Z');
        return row;
      },
      deleteMany: async ({ where }: { where: { id: string; userId: string } }) => {
        const before = state.savedSearches.length;
        state.savedSearches = state.savedSearches.filter(s => !(s.id === where.id && s.userId === where.userId));
        return { count: before - state.savedSearches.length };
      }
    },
    funnelDailyMetric: {
      upsert: async ({ where: { day_step } }: { where: { day_step: { day: string; step: string } } }) => {
        const key = `${day_step.day}::${day_step.step}`;
        const next = (state.funnel.get(key) || 0) + 1;
        state.funnel.set(key, next);
        return { id: key, day: day_step.day, step: day_step.step, count: next, updatedAt: new Date() };
      },
      findMany: async () =>
        Array.from(state.funnel.entries()).map(([key, count]) => {
          const [day, step] = key.split('::');
          return { id: key, day, step, count, updatedAt: new Date() };
        })
    }
  }
}));

import { GET as getSavedSearches, POST as createSavedSearch, PATCH as patchSavedSearch, DELETE as deleteSavedSearch } from '@/app/api/user/saved-searches/route';
import { POST as postFunnel, GET as getFunnel } from '@/app/api/analytics/funnel/route';

beforeEach(() => {
  state.userId = 'user-a';
  state.isAdmin = false;
  state.savedSearches = [];
  state.funnel.clear();
});

describe('Saved searches & privacy-conscious funnel APIs', () => {
  it('defaults saved search alertsEnabled to false and prevents cross-user IDOR modifications', async () => {
    const createReq = new NextRequest('http://localhost/api/user/saved-searches', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        queryParams: { skill: 'Python', remote: 'remote', ignoredField: 'drop-me' }
      })
    });
    const createRes = await createSavedSearch(createReq);
    expect(createRes.status).toBe(201);
    const createdJson = await createRes.json();
    expect(createdJson.savedSearch.alertsEnabled).toBe(false);
    expect(createdJson.savedSearch.queryParams).toEqual({ skill: 'Python', remote: 'remote' });

    const listRes = await getSavedSearches();
    const listJson = await listRes.json();
    expect(listJson.savedSearches).toHaveLength(1);

    // User B attempts to mutate or delete User A's saved search
    state.userId = 'user-b';
    const patchForeign = await patchSavedSearch(
      new NextRequest('http://localhost/api/user/saved-searches', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ id: createdJson.savedSearch.id, alertsEnabled: true })
      })
    );
    expect(patchForeign.status).toBe(404);

    const deleteForeign = await deleteSavedSearch(
      new NextRequest(`http://localhost/api/user/saved-searches?id=${createdJson.savedSearch.id}`, {
        method: 'DELETE'
      })
    );
    expect(deleteForeign.status).toBe(404);

    // Owner explicitly opts into alerts and can later delete
    state.userId = 'user-a';
    const patchOwn = await patchSavedSearch(
      new NextRequest('http://localhost/api/user/saved-searches', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ id: createdJson.savedSearch.id, alertsEnabled: true })
      })
    );
    expect(patchOwn.status).toBe(200);
    expect((await patchOwn.json()).savedSearch.alertsEnabled).toBe(true);
  });

  it('returns the existing saved search instead of storing the same filters twice', async () => {
    const save = (queryParams: Record<string, string>) =>
      createSavedSearch(
        new NextRequest('http://localhost/api/user/saved-searches', { method: 'POST', body: JSON.stringify({ queryParams }) })
      );
    const first = await (await save({ skill: 'Python', remote: 'remote' })).json();
    const again = await (await save({ remote: 'remote', skill: 'Python' })).json();
    expect(again.savedSearch.id).toBe(first.savedSearch.id);
    expect(state.savedSearches).toHaveLength(1);
  });

  it('tracks aggregate funnel steps while honoring DNT/GPC headers and blocking non-admin reads', async () => {
    const dntRes = await postFunnel(
      new NextRequest('http://localhost/api/analytics/funnel', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', dnt: '1' },
        body: JSON.stringify({ step: 'search' })
      })
    );
    expect((await dntRes.json()).skipped).toBe('privacy_header');

    const badStep = await postFunnel(
      new NextRequest('http://localhost/api/analytics/funnel', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ step: 'user_email_dump' })
      })
    );
    expect(badStep.status).toBe(400);

    for (const step of ['search', 'detail', 'apply', 'save', 'return']) {
      const okRes = await postFunnel(
        new NextRequest('http://localhost/api/analytics/funnel', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ step })
        })
      );
      expect(okRes.status).toBe(200);
    }

    const forbiddenGet = await getFunnel();
    expect(forbiddenGet.status).toBe(403);

    state.isAdmin = true;
    const adminGet = await getFunnel();
    expect(adminGet.status).toBe(200);
    const data = await adminGet.json();
    expect(data.totals7d).toEqual({ search: 1, detail: 1, apply: 1, save: 1, return: 1 });
  });
});
