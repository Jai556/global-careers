import crypto from 'crypto';
import { describe, it, expect, beforeAll, afterAll, vi } from 'vitest';
import { NextRequest } from 'next/server';

const { mockAuth } = vi.hoisted(() => ({
  mockAuth: vi.fn()
}));

vi.mock('@/auth', () => ({
  auth: () => mockAuth()
}));

import { prisma } from '@/lib/prisma';
import { POST as postProfile, GET as getProfile } from '@/app/api/user/profile/route';
import { PUT as putPreferences } from '@/app/api/user/preferences/route';
import { POST as postContact, GET as getContact } from '@/app/api/contact/route';
import {
  EXPERIENCE_LEVEL_OPTIONS,
  JOB_FILTER_EXPERIENCE_OPTIONS,
  LOCATION_SUGGESTIONS,
  TARGET_ROLE_OPTIONS,
  WORK_MODE_OPTIONS
} from '@/data/preferencesCatalog';

describe('Profile GitHub, Preferences Dropdown Catalog & Contact Support API', () => {
  const runId = crypto.randomUUID().slice(0, 8);
  const email = `test_prefs_${runId}@example.com`;
  let userId = '';
  const createdSupportIds: string[] = [];

  beforeAll(async () => {
    const user = await prisma.user.create({
      data: {
        email,
        name: 'Prefs Test User'
      }
    });
    userId = user.id;
  });

  afterAll(async () => {
    if (createdSupportIds.length > 0) {
      await prisma.supportMessage.deleteMany({ where: { id: { in: createdSupportIds } } });
    }
    await prisma.rateLimitBucket.deleteMany({
      where: {
        key: { startsWith: 'contact:' }
      }
    }).catch(() => {});
    if (userId) {
      await prisma.userPreference.deleteMany({ where: { userId } });
      await prisma.user.deleteMany({ where: { id: userId } });
    }
    await prisma.$disconnect();
  });

  it('saves and returns GitHub URL alongside LinkedIn on profile API', async () => {
    mockAuth.mockResolvedValue({ user: { id: userId, email } });

    const postRes = await postProfile(
      new NextRequest('http://localhost/api/user/profile', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          github: 'github.com/praveen-dev',
          linkedin: 'https://linkedin.com/in/praveen-dev'
        })
      })
    );
    expect(postRes.status).toBe(200);
    const postJson = await postRes.json();
    expect(postJson.user.github).toBe('https://github.com/praveen-dev');

    const getRes = await getProfile();
    expect(getRes.status).toBe(200);
    const getJson = await getRes.json();
    expect(getJson.user.github).toBe('https://github.com/praveen-dev');
  });

  it('saves workModes, preferredCities, targetRoles, and graduate experienceLevel', async () => {
    mockAuth.mockResolvedValue({ user: { id: userId, email } });

    const res = await putPreferences(
      new NextRequest('http://localhost/api/user/preferences', {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          targetRoles: ['Graduate Software Engineer', 'Backend Developer'],
          preferredCities: ['Bengaluru', 'Tokyo'],
          workModes: ['remote', 'hybrid'],
          experienceLevel: 'graduate'
        })
      })
    );

    expect(res.status).toBe(200);
    const json = await res.json();
    expect(json.preferences.experienceLevel).toBe('graduate');
    expect(json.preferences.workModes).toEqual(['remote', 'hybrid']);
    expect(json.preferences.preferredCities).toEqual(['Bengaluru', 'Tokyo']);
    expect(json.preferences.targetRoles).toEqual(['Graduate Software Engineer', 'Backend Developer']);
  });

  it('exposes graduate experience, work modes, target roles, and country/city searchable catalog', () => {
    expect(EXPERIENCE_LEVEL_OPTIONS.some(o => o.value === 'graduate')).toBe(true);
    expect(JOB_FILTER_EXPERIENCE_OPTIONS.some(o => o.value === 'graduate')).toBe(true);
    expect(WORK_MODE_OPTIONS.map(o => o.value)).toEqual(['remote', 'hybrid', 'onsite']);
    expect(TARGET_ROLE_OPTIONS.some(o => o.value === 'Graduate Software Engineer')).toBe(true);

    // Searching by country name ("india") must surface cities in India + All Cities in India
    const indiaMatches = LOCATION_SUGGESTIONS.filter(
      opt =>
        opt.label.toLowerCase().includes('india') ||
        opt.meta?.toLowerCase() === 'india' ||
        opt.keywords?.includes('india')
    );
    expect(indiaMatches.some(o => o.value === 'Bengaluru')).toBe(true);
    expect(indiaMatches.some(o => o.value === 'Hyderabad')).toBe(true);
    expect(indiaMatches.some(o => o.value === 'India')).toBe(true);
  });

  it('stores contact bug/suggestion reports and emails praveen13112004@gmail.com when Resend is configured', async () => {
    mockAuth.mockResolvedValue({ user: { id: userId, email, name: 'Prefs Test User' } });

    // 1. Validation check
    const badRes = await postContact(
      new NextRequest('http://localhost/api/contact', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ name: 'A', email: 'not-an-email', subject: 'hi', message: 'short' })
      })
    );
    expect(badRes.status).toBe(400);

    // 2. Successful persistence + Resend forwarding to praveen13112004@gmail.com
    const prevResend = process.env.RESEND_API_KEY;
    const prevFetch = global.fetch;
    process.env.RESEND_API_KEY = 're_test_key_mock';
    let capturedEmailPayload: { to: string[]; subject: string } | undefined;

    global.fetch = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = String(input);
      if (url === 'https://api.resend.com/emails') {
        capturedEmailPayload = JSON.parse(String(init?.body || '{}'));
        return new Response(JSON.stringify({ id: 'email_mock_123' }), { status: 200 });
      }
      return new Response('{}', { status: 200 });
    }) as typeof fetch;

    try {
      const okRes = await postContact(
        new NextRequest('http://localhost/api/contact', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', 'x-forwarded-for': '203.0.113.42' },
          body: JSON.stringify({
            name: 'Prefs Test User',
            email,
            category: 'bug',
            subject: 'Work mode toggle visual check',
            message: 'Testing bug submission routing cleanly to praveen13112004@gmail.com.',
            pageUrl: 'https://smoky-xi.vercel.app/dashboard'
          })
        })
      );

      expect(okRes.status).toBe(200);
      const okJson = await okRes.json();
      expect(okJson.success).toBe(true);
      expect(okJson.recipientEmail).toBe('praveen13112004@gmail.com');
      expect(okJson.deliveredViaEmail).toBe(true);
      expect(okJson.mailtoUrl).toContain('mailto:praveen13112004@gmail.com');
      expect(capturedEmailPayload?.to).toContain('praveen13112004@gmail.com');
      createdSupportIds.push(okJson.id);

      const savedRow = await prisma.supportMessage.findUnique({ where: { id: okJson.id } });
      expect(savedRow?.deliveryStatus).toBe('EMAILED');
      expect(savedRow?.category).toBe('bug');
    } finally {
      global.fetch = prevFetch;
      if (prevResend !== undefined) process.env.RESEND_API_KEY = prevResend;
      else delete process.env.RESEND_API_KEY;
    }

    // 3. Non-admin caller must receive 403 on GET /api/contact
    const nonAdminRes = await getContact();
    expect(nonAdminRes.status).toBe(403);
  });
});
