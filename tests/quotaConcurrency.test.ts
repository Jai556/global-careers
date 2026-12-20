import crypto from 'crypto';
import { describe, it, expect, beforeAll, afterAll, vi } from 'vitest';
import { NextRequest } from 'next/server';

const mockAuth = vi.fn();
vi.mock('@/auth', () => ({
  auth: () => mockAuth()
}));

import { prisma } from '@/lib/prisma';
import { generateRunnerApiKey } from '@/lib/runnerAuth';
import { POST as submitApplication } from '@/app/api/user/applications/route';

describe('FIX 7: Atomic 15/day AUTO Quota Concurrency Control', () => {
  const testRunId = crypto.randomUUID().slice(0, 8);
  let testUserId = '';
  const testUserEmail = `test_quota_${testRunId}@example.com`;
  let runnerKey = '';

  beforeAll(async () => {
    const creds = generateRunnerApiKey();
    runnerKey = creds.plaintextKey;

    const user = await prisma.user.create({
      data: {
        email: testUserEmail,
        name: 'Quota Concurrency Tester',
        dailyApplicationsCount: 0,
        lastApplicationDate: null,
        runnerApiKeyHash: creds.keyHash
      }
    });
    testUserId = user.id;
  });

  afterAll(async () => {
    if (testUserId) {
      await prisma.applicationRecord.deleteMany({ where: { userId: testUserId } });
      await prisma.user.deleteMany({ where: { id: testUserId } });
    }
    await prisma.$disconnect();
  });

  it('allows strictly 15 of 20 concurrent AUTO submissions under PostgreSQL row locks', { timeout: 90000 }, async () => {
    const requests = Array.from({ length: 20 }, (_, idx) => {
      const req = new NextRequest('http://localhost/api/user/applications', {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${runnerKey}`,
          'Content-Type': 'application/json'
        },
        body: JSON.stringify({
          company: 'Stripe',
          title: `Concurrent Engineer #${idx}`,
          url: `https://stripe.com/jobs/${testRunId}/${idx}`,
          status: 'SUBMITTED',
          source: 'AUTO'
        })
      });
      return submitApplication(req);
    });

    const responses = await Promise.all(requests);
    const statuses = responses.map(r => r.status);
    const createdCount = statuses.filter(s => s === 201).length;
    const rateLimitedCount = statuses.filter(s => s === 429).length;

    expect(createdCount).toBe(15);
    expect(rateLimitedCount).toBe(5);

    const updatedUser = await prisma.user.findUnique({ where: { id: testUserId } });
    expect(updatedUser?.dailyApplicationsCount).toBe(15);

    // FAILED AUTO submission should NOT consume quota and should succeed even at 15/15
    const failedReq = new NextRequest('http://localhost/api/user/applications', {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${runnerKey}`,
        'Content-Type': 'application/json'
      },
      body: JSON.stringify({
        company: 'Figma',
        title: 'Failed Role',
        url: `https://figma.com/jobs/${testRunId}/failed`,
        status: 'FAILED',
        source: 'AUTO'
      })
    });
    const failedRes = await submitApplication(failedReq);
    expect(failedRes.status).toBe(201);

    // MANUAL user application should NOT be blocked by AUTO cap
    mockAuth.mockResolvedValueOnce({ user: { email: testUserEmail } });
    const manualReq = new NextRequest('http://localhost/api/user/applications', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        company: 'Linear',
        title: 'Manual Role',
        url: `https://linear.app/jobs/${testRunId}/manual`,
        status: 'SUBMITTED',
        source: 'MANUAL'
      })
    });
    const manualRes = await submitApplication(manualReq);
    expect(manualRes.status).toBe(201);

    const userAfterExtras = await prisma.user.findUnique({ where: { id: testUserId } });
    expect(userAfterExtras?.dailyApplicationsCount).toBe(15);
  });
});
