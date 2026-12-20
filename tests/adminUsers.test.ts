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
import { GET as getAdminUsers } from '@/app/api/admin/users/route';

describe('Admin Users & Signups Endpoint (/api/admin/users)', () => {
  const runId = crypto.randomUUID().slice(0, 8);
  const regularEmail = `regular_${runId}@example.com`;
  const adminEmail = `admin_users_${runId}@example.com`;
  const originalAdminEmails = process.env.ADMIN_EMAILS;
  let regularUserId = '';
  let adminUserId = '';

  beforeAll(async () => {
    process.env.ADMIN_EMAILS = adminEmail;

    const regularUser = await prisma.user.create({
      data: {
        email: regularEmail,
        name: `Candidate ${runId}`,
        collegeName: `IIT Test ${runId}`,
        degreeBranch: 'B.Tech CSE',
        graduationYear: 2026,
        readinessScore: 82,
        resumeUrl: 'resumes/fake/test.pdf',
        resumeParsedText: 'PRIVATE_RESUME_CONTENT_MUST_NOT_LEAK',
        runnerApiKeyHash: `hash_${runId}`,
        fingerprintHash: `fp_${runId}`
      }
    });
    regularUserId = regularUser.id;

    const adminUser = await prisma.user.create({
      data: {
        email: adminEmail,
        name: 'Admin Tester'
      }
    });
    adminUserId = adminUser.id;
  });

  afterAll(async () => {
    process.env.ADMIN_EMAILS = originalAdminEmails;
    const ids = [regularUserId, adminUserId].filter(Boolean);
    if (ids.length > 0) {
      await prisma.user.deleteMany({ where: { id: { in: ids } } });
    }
    await prisma.$disconnect();
  });

  it('rejects unauthenticated callers with 401 and non-admin callers with 403', async () => {
    mockAuth.mockResolvedValue(null);
    const unauthRes = await getAdminUsers(new NextRequest('http://localhost/api/admin/users'));
    expect(unauthRes.status).toBe(401);

    mockAuth.mockResolvedValue({ user: { id: regularUserId, email: regularEmail } });
    const forbiddenRes = await getAdminUsers(new NextRequest('http://localhost/api/admin/users'));
    expect(forbiddenRes.status).toBe(403);
  });

  it('returns stats and sanitized user rows for verified admin sessions without leaking private hashes or resume text', async () => {
    mockAuth.mockResolvedValue({ user: { id: adminUserId, email: adminEmail } });

    const res = await getAdminUsers(
      new NextRequest(`http://localhost/api/admin/users?q=${encodeURIComponent(runId)}`)
    );
    expect(res.status).toBe(200);

    const json = await res.json();
    expect(json.stats.totalUsers).toBeGreaterThanOrEqual(2);
    expect(json.stats.newLast24h).toBeGreaterThanOrEqual(2);

    const candidateRow = json.users.find((u: { email: string }) => u.email === regularEmail);
    expect(candidateRow).toBeDefined();
    expect(candidateRow.hasResume).toBe(true);
    expect(candidateRow.hasTelegram).toBe(false);
    expect(candidateRow.collegeName).toBe(`IIT Test ${runId}`);
    expect(candidateRow.readinessScore).toBe(82);

    // Must never leak internal security hashes, R2 keys, or private resume text
    expect(candidateRow.runnerApiKeyHash).toBeUndefined();
    expect(candidateRow.fingerprintHash).toBeUndefined();
    expect(candidateRow.resumeParsedText).toBeUndefined();
    expect(candidateRow.resumeUrl).toBeUndefined();
  });
});
