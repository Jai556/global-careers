import { beforeEach, describe, expect, it, vi } from 'vitest';

const mockPrisma = vi.hoisted(() => ({
  jobSource: {
    upsert: vi.fn(),
    update: vi.fn()
  },
  syncRun: {
    create: vi.fn(),
    update: vi.fn(),
    updateMany: vi.fn(),
    deleteMany: vi.fn()
  },
  rateLimitBucket: {
    deleteMany: vi.fn()
  },
  job: {
    count: vi.fn(),
    findMany: vi.fn(),
    upsert: vi.fn(),
    updateMany: vi.fn(),
    deleteMany: vi.fn()
  }
}));

vi.mock('@/lib/prisma', () => ({ prisma: mockPrisma }));

import { JOB_LIST_SELECT, jobSearchWhere } from '@/lib/jobSearch';
import { enrichNormalizedJob } from '@/lib/ingestion/enrichJob';
import { upsertJob } from '@/lib/ingestion/upsertJob';
import { runJobIngestion } from '@/lib/ingestion/syncJobs';
import { ArbeitnowAdapter } from '@/lib/sources/arbeitnow';
import { AdzunaAdapter } from '@/lib/sources/adzuna';
import { RemotiveAdapter } from '@/lib/sources/remotive';
import { GreenhouseAdapter } from '@/lib/sources/greenhouse';
import { AshbyAdapter } from '@/lib/sources/ashby';
import { LeverAdapter } from '@/lib/sources/lever';

const staticRates = {
  rates: { USD: 85, INR: 1 },
  fixingDate: '2026-12-28',
  fetchedAtMs: Date.now(),
  source: 'db_cache' as const
};

beforeEach(() => {
  vi.resetAllMocks();
  mockPrisma.jobSource.upsert.mockResolvedValue({ id: 'src_1', name: 'Arbeitnow', enabled: true });
  mockPrisma.jobSource.update.mockResolvedValue({});
  mockPrisma.syncRun.updateMany.mockResolvedValue({ count: 1 });
  mockPrisma.syncRun.create.mockResolvedValue({ id: 'run_1' });
  mockPrisma.syncRun.update.mockResolvedValue({});
  mockPrisma.syncRun.deleteMany.mockResolvedValue({ count: 0 });
  mockPrisma.rateLimitBucket.deleteMany.mockResolvedValue({ count: 0 });
  mockPrisma.job.count.mockResolvedValue(4200);
  mockPrisma.job.upsert.mockResolvedValue({
    id: 'db_1',
    job_id: 'arb_changed',
    sourceId: 'src_1',
    sourceJobId: 'changed'
  });
  mockPrisma.job.updateMany.mockResolvedValue({ count: 1 });
  mockPrisma.job.deleteMany.mockResolvedValue({ count: 5 });
});

describe('Low-egress search and resilient job sync pipeline', () => {
  it('omits job_description from JOB_LIST_SELECT and keeps skill queries off TOAST blobs', () => {
    expect('job_description' in JOB_LIST_SELECT).toBe(false);
    const serialized = JSON.stringify(jobSearchWhere({ skill: 'Python' }));
    expect(serialized).not.toContain('job_description');
    expect(serialized).toContain('skills');
    expect(serialized).toContain('job_title');
  });

  it('marks rolling aggregators separately from full-board ATS snapshots', () => {
    expect(ArbeitnowAdapter.syncStrategy).toBe('rolling');
    expect(AdzunaAdapter.syncStrategy).toBe('rolling');
    expect(RemotiveAdapter.syncStrategy).toBe('rolling');
    expect(GreenhouseAdapter.syncStrategy ?? 'snapshot').toBe('snapshot');
    expect(AshbyAdapter.syncStrategy ?? 'snapshot').toBe('snapshot');
    expect(LeverAdapter.syncStrategy ?? 'snapshot').toBe('snapshot');
  });

  it('bounds persisted description length and requests a compact select in upsertJob', async () => {
    const oversized = 'A'.repeat(12000);
    const enriched = enrichNormalizedJob({
      sourceId: 'src_1',
      sourceName: 'Remotive',
      sourceJobId: 'rem_1',
      jobTitle: 'Backend Engineer',
      companyName: 'Acme',
      country: 'Germany',
      countryCode: 'DE',
      city: 'Berlin',
      location: 'Berlin',
      remoteStatus: 'remote',
      salaryDisclosed: false,
      experienceRequired: 'Experience Required',
      educationRequired: 'Degree Preferred',
      skills: [],
      jobType: 'full-time',
      jobDescription: oversized,
      sourceUrl: 'https://example.com/1',
      applicationUrl: 'https://example.com/1',
      postedDate: new Date('2026-12-28T00:00:00Z'),
      lastChecked: new Date('2026-12-28T00:00:00Z'),
      lastSeenAt: new Date('2026-12-28T00:00:00Z'),
      language: 'en',
      visaSponsorship: false,
      isStartup: false,
      isExpired: false
    });
    expect(enriched.jobDescription.length).toBe(6000);

    await upsertJob(enriched, staticRates);
    const callArg = mockPrisma.job.upsert.mock.calls[0]?.[0];
    expect(callArg?.select).toEqual({
      id: true,
      job_id: true,
      sourceId: true,
      sourceJobId: true
    });
  });

  it('recovers stale RUNNING runs, skips unchanged upserts, and unblocks rolling-feed expiration/pruning', async () => {
    const now = new Date('2026-12-28T12:00:00Z');
    const twelveHoursAgo = new Date(now.getTime() - 12 * 60 * 60 * 1000);

    mockPrisma.job.findMany.mockResolvedValue([
      {
        sourceJobId: 'unchanged_1',
        job_title: 'Platform Engineer',
        location: 'Berlin, Germany',
        remote_status: 'hybrid',
        application_url: 'https://example.com/unchanged',
        salary_min: null,
        salary_max: null,
        is_expired: false,
        last_checked: twelveHoursAgo
      },
      {
        sourceJobId: 'changed_1',
        job_title: 'Old Title',
        location: 'Berlin, Germany',
        remote_status: 'hybrid',
        application_url: 'https://example.com/changed',
        salary_min: null,
        salary_max: null,
        is_expired: false,
        last_checked: twelveHoursAgo
      }
    ]);

    const rollingMock = {
      name: 'Arbeitnow',
      baseUrl: 'https://arbeitnow.example.com',
      syncStrategy: 'rolling' as const,
      async fetchAndNormalize({ sourceId, fetchedAt }: { sourceId: string; fetchedAt: Date }) {
        return {
          warnings: [],
          jobs: [
            {
              sourceId,
              sourceName: 'Arbeitnow',
              sourceJobId: 'unchanged_1',
              jobTitle: 'Platform Engineer',
              companyName: 'Acme',
              country: 'Germany',
              countryCode: 'DE',
              city: 'Berlin',
              location: 'Berlin, Germany',
              remoteStatus: 'hybrid' as const,
              salaryDisclosed: false,
              experienceRequired: '2+ years',
              educationRequired: 'BS',
              skills: ['Python'],
              jobType: 'full-time',
              jobDescription: 'Long description',
              sourceUrl: 'https://example.com/unchanged',
              applicationUrl: 'https://example.com/unchanged',
              postedDate: twelveHoursAgo,
              lastChecked: fetchedAt,
              lastSeenAt: fetchedAt,
              language: 'en',
              visaSponsorship: false,
              isStartup: false,
              isExpired: false
            },
            {
              sourceId,
              sourceName: 'Arbeitnow',
              sourceJobId: 'changed_1',
              jobTitle: 'Senior Platform Engineer',
              companyName: 'Acme',
              country: 'Germany',
              countryCode: 'DE',
              city: 'Berlin',
              location: 'Berlin, Germany',
              remoteStatus: 'hybrid' as const,
              salaryDisclosed: false,
              experienceRequired: '5+ years',
              educationRequired: 'BS',
              skills: ['Python'],
              jobType: 'full-time',
              jobDescription: 'Updated title triggers upsert',
              sourceUrl: 'https://example.com/changed',
              applicationUrl: 'https://example.com/changed',
              postedDate: twelveHoursAgo,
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
    };

    const summary = await runJobIngestion({
      adapters: [rollingMock],
      ratesSnapshot: staticRates,
      now,
      acquireAdvisoryLock: async () => true,
      releaseAdvisoryLock: async () => {}
    });

    // Recovered stuck RUNNING runs older than 20 minutes
    expect(mockPrisma.syncRun.updateMany).toHaveBeenCalledTimes(1);
    // Unchanged row batched via updateMany; only changed row triggered upsert
    expect(mockPrisma.job.upsert).toHaveBeenCalledTimes(1);
    expect(mockPrisma.job.updateMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: { sourceId: 'src_1', sourceJobId: { in: ['unchanged_1'] } }
      })
    );
    // Rolling feed bypassed 30% floor (2 fetched vs 4200 active!) and ran 5d expiration & 5d prune
    expect(summary.status).toBe('completed');
    expect(summary.sources[0].status).toBe('SUCCESS');
    const expireCall = mockPrisma.job.updateMany.mock.calls.find(
      c => c[0]?.data?.is_expired === true
    );
    expect(expireCall).toBeTruthy();
    expect(mockPrisma.job.deleteMany).toHaveBeenCalled();
    expect(mockPrisma.syncRun.deleteMany).toHaveBeenCalledTimes(1);
    expect(mockPrisma.rateLimitBucket.deleteMany).toHaveBeenCalledTimes(1);
  });
});
