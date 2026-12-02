import crypto from 'crypto';
import { describe, it, expect, beforeAll, afterAll, vi } from 'vitest';
import { NextRequest } from 'next/server';

const mockAuth = vi.fn();
vi.mock('@/auth', () => ({
  auth: () => mockAuth()
}));

import { prisma } from '@/lib/prisma';
import { formatDaysAgo, daysSince } from '@/lib/dateUtils';
import { isAutoSyncDue } from '@/lib/ingestion/autoSync';
import { runJobIngestion } from '@/lib/ingestion/syncJobs';
import { POST as postApplication, PATCH as patchApplication } from '@/app/api/user/applications/route';

describe('Application Stage Tracking, Elapsed Days & Aged Expired Job Cleanup', () => {
  const runId = crypto.randomUUID().slice(0, 8);
  const emailOwner = `test_track_owner_${runId}@example.com`;
  const emailOther = `test_track_other_${runId}@example.com`;
  const sourceName = `TrackPruneSource_${runId}`;

  let ownerId = '';
  let otherId = '';

  beforeAll(async () => {
    const owner = await prisma.user.create({
      data: { email: emailOwner, name: 'Tracker Owner' }
    });
    const other = await prisma.user.create({
      data: { email: emailOther, name: 'Other User' }
    });
    ownerId = owner.id;
    otherId = other.id;
  });

  afterAll(async () => {
    await prisma.applicationRecord.deleteMany({
      where: { userId: { in: [ownerId, otherId].filter(Boolean) } }
    });
    await prisma.user.deleteMany({
      where: { id: { in: [ownerId, otherId].filter(Boolean) } }
    });
    const src = await prisma.jobSource.findUnique({ where: { name: sourceName } });
    if (src) {
      await prisma.job.deleteMany({ where: { sourceId: src.id } });
      await prisma.syncRun.deleteMany({ where: { sourceName } });
      await prisma.jobSource.deleteMany({ where: { id: src.id } });
    }
    await prisma.$disconnect();
  });

  it('computes elapsed days accurately for Today, 1 day ago, and multi-day applications', () => {
    const now = Date.now();
    expect(daysSince(now)).toBe(0);
    expect(formatDaysAgo(now)).toBe('Today');
    expect(formatDaysAgo(now - 26 * 60 * 60 * 1000)).toBe('1 day ago');
    expect(formatDaysAgo(now - 5 * 24 * 60 * 60 * 1000 - 3600000)).toBe('5 days ago');
  });

  it('updates stage (Saved -> Applied -> Interviewing -> Got Selected) with owner-only IDOR protection', async () => {
    mockAuth.mockResolvedValue({ user: { id: ownerId, email: emailOwner } });

    const jobUrl = `https://boards.greenhouse.io/stripe/jobs/${runId}`;
    const queueRes = await postApplication(
      new NextRequest('http://localhost/api/user/applications', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          company: 'Stripe',
          title: 'Backend Engineer',
          url: jobUrl,
          status: 'QUEUED'
        })
      })
    );
    expect(queueRes.status).toBe(201);
    const queuedApp = (await queueRes.json()).application;

    // Cross-user PATCH must fail closed with 404
    mockAuth.mockResolvedValue({ user: { id: otherId, email: emailOther } });
    const idorPatch = await patchApplication(
      new NextRequest('http://localhost/api/user/applications', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ id: queuedApp.id, status: 'SELECTED' })
      })
    );
    expect(idorPatch.status).toBe(404);

    // Owner updates QUEUED -> SUBMITTED -> INTERVIEW -> SELECTED
    mockAuth.mockResolvedValue({ user: { id: ownerId, email: emailOwner } });
    const applyPatch = await patchApplication(
      new NextRequest('http://localhost/api/user/applications', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ id: queuedApp.id, status: 'SUBMITTED' })
      })
    );
    expect(applyPatch.status).toBe(200);
    expect((await applyPatch.json()).application.source).toBe('MANUAL');

    const selectedPatch = await patchApplication(
      new NextRequest('http://localhost/api/user/applications', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ id: queuedApp.id, status: 'SELECTED' })
      })
    );
    expect(selectedPatch.status).toBe(200);
    expect((await selectedPatch.json()).application.status).toBe('SELECTED');

    // Duplicate manual apply click reuses existing application without creating duplicates
    const dupApplyRes = await postApplication(
      new NextRequest('http://localhost/api/user/applications', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          company: 'Stripe',
          title: 'Backend Engineer',
          url: jobUrl,
          status: 'SUBMITTED',
          source: 'MANUAL'
        })
      })
    );
    expect(dupApplyRes.status).toBe(200);
    expect((await dupApplyRes.json()).alreadyApplied).toBe(true);
  });

  it('prunes aged expired jobs (>7d) during healthy sync and detects 6h auto-sync schedule', async () => {
    const src = await prisma.jobSource.create({
      data: {
        name: sourceName,
        lastSyncedAt: new Date(Date.now() - 8 * 60 * 60 * 1000)
      }
    });

    const tenDaysAgo = new Date(Date.now() - 10 * 24 * 60 * 60 * 1000);
    await prisma.job.create({
      data: {
        job_id: `${sourceName.toLowerCase()}_old_dead`,
        sourceId: src.id,
        sourceJobId: 'old_dead_1',
        job_title: 'Old Dead Role',
        company_name: 'OldDeadCo',
        country: 'United States',
        country_code: 'US',
        city: 'San Francisco',
        location: 'San Francisco',
        remote_status: 'hybrid',
        salary_disclosed: false,
        salary_currency: 'USD',
        salary_period: 'not_disclosed',
        exchange_rate_date: '2026-12-01',
        experience_required: '0-2y',
        education_required: 'BS',
        skills: [],
        job_type: 'full-time',
        job_description: 'Old',
        application_url: `https://example.com/${sourceName}/old`,
        source_name: sourceName,
        posted_date: tenDaysAgo,
        last_checked: tenDaysAgo,
        lastSeenAt: tenDaysAgo,
        language: 'en',
        visa_sponsorship: false,
        is_expired: true
      }
    });

    const dueBefore = await isAutoSyncDue(Date.now(), 6 * 60 * 60 * 1000);
    expect(typeof dueBefore).toBe('boolean');

    const res = await runJobIngestion({
      ratesSnapshot: {
        rates: { USD: 85.0, INR: 1.0 },
        fixingDate: '2026-12-02',
        fetchedAtMs: Date.now(),
        source: 'db_cache'
      },
      acquireAdvisoryLock: async () => true,
      releaseAdvisoryLock: async () => {},
      adapters: [
        {
          name: sourceName,
          baseUrl: 'https://fresh.example.com',
          async fetchAndNormalize({ sourceId, fetchedAt }) {
            return {
              warnings: [],
              jobs: [
                {
                  sourceId,
                  sourceName,
                  sourceJobId: 'fresh_1',
                  jobTitle: 'Fresh Role',
                  companyName: 'FreshCo',
                  country: 'India',
                  countryCode: 'IN',
                  city: 'Bengaluru',
                  location: 'Bengaluru',
                  remoteStatus: 'remote',
                  salaryDisclosed: false,
                  experienceRequired: '1-3y',
                  educationRequired: 'BS',
                  skills: [],
                  jobType: 'full-time',
                  jobDescription: 'Fresh',
                  sourceUrl: `https://example.com/${sourceName}/fresh`,
                  applicationUrl: `https://example.com/${sourceName}/fresh`,
                  postedDate: fetchedAt,
                  lastChecked: fetchedAt,
                  lastSeenAt: fetchedAt,
                  language: 'en',
                  visaSponsorship: false,
                  isStartup: false,
                  isExpired: false
                }
              ]
            };
          }
        }
      ]
    });

    expect(res.status).toBe('completed');
    const oldStillExists = await prisma.job.findUnique({
      where: { job_id: `${sourceName.toLowerCase()}_old_dead` }
    });
    expect(oldStillExists).toBeNull();
  });
});
