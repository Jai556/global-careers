import crypto from 'crypto';
import { describe, it, expect, beforeAll, afterAll, vi } from 'vitest';
import { NextRequest } from 'next/server';

const mockAuth = vi.fn();
vi.mock('@/auth', () => ({
  auth: () => mockAuth()
}));

import { prisma } from '@/lib/prisma';
import { GET as getViews, POST as postView } from '@/app/api/user/views/route';

describe('FIX 6: Unified PostgreSQL ViewedJob Persistence', () => {
  const testRunId = crypto.randomUUID().slice(0, 8);
  let testUserId = '';
  const testUserEmail = `test_views_${testRunId}@example.com`;
  let targetJobId = '';
  let createdTempJob = false;

  beforeAll(async () => {
    const user = await prisma.user.create({
      data: {
        email: testUserEmail,
        name: 'View Tracker Tester'
      }
    });
    testUserId = user.id;

    const existingJob = await prisma.job.findFirst({ select: { job_id: true } });
    if (existingJob) {
      targetJobId = existingJob.job_id;
    } else {
      const tempJob = await prisma.job.create({
        data: {
          job_id: `test_job_${testRunId}`,
          company_name: 'TestCorp',
          job_title: 'Software Engineer',
          job_description: 'Test job description',
          country: 'USA',
          country_code: 'US',
          city: 'Remote',
          location: 'Remote',
          remote_status: 'remote',
          salary_disclosed: false,
          salary_currency: 'USD',
          salary_period: 'year',
          exchange_rate_date: '2026-01-01',
          experience_required: '0 years',
          education_required: 'B.Tech',
          skills: ['TypeScript'],
          job_type: 'full-time',
          source_name: 'test',
          application_url: `https://example.com/apply/${testRunId}`,
          posted_date: new Date(),
          last_checked: new Date(),
          language: 'en',
          visa_sponsorship: false
        }
      });
      targetJobId = tempJob.job_id;
      createdTempJob = true;
    }
  });

  afterAll(async () => {
    if (testUserId) {
      await prisma.viewedJob.deleteMany({ where: { userId: testUserId } });
      await prisma.user.deleteMany({ where: { id: testUserId } });
    }
    if (createdTempJob && targetJobId) {
      await prisma.job.deleteMany({ where: { job_id: targetJobId } });
    }
    await prisma.$disconnect();
  });

  it('rejects unauthenticated requests with 401 and idempotently upserts ViewedJob rows', async () => {
    mockAuth.mockResolvedValueOnce(null);
    const unauthRes = await getViews();
    expect(unauthRes.status).toBe(401);

    // 1st view POST
    mockAuth.mockResolvedValueOnce({ user: { email: testUserEmail } });
    const postRes1 = await postView(
      new NextRequest('http://localhost/api/user/views', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ jobId: targetJobId })
      })
    );
    expect(postRes1.status).toBe(200);
    const data1 = await postRes1.json();
    expect(data1.view.jobId).toBe(targetJobId);

    // 2nd identical view POST refreshes timestamp cleanly without duplicates
    mockAuth.mockResolvedValueOnce({ user: { email: testUserEmail } });
    const postRes2 = await postView(
      new NextRequest('http://localhost/api/user/views', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ jobId: targetJobId })
      })
    );
    expect(postRes2.status).toBe(200);

    // GET returns single persisted row
    mockAuth.mockResolvedValueOnce({ user: { email: testUserEmail } });
    const getRes = await getViews();
    expect(getRes.status).toBe(200);
    const getData = await getRes.json();
    expect(getData.views.length).toBe(1);
    expect(getData.views[0].jobId).toBe(targetJobId);
  });
});
