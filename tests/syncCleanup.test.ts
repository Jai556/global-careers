import crypto from 'crypto';
import { afterAll, describe, expect, it } from 'vitest';
import { NextRequest } from 'next/server';
import { prisma } from '@/lib/prisma';
import { enrichNormalizedJob } from '@/lib/ingestion/enrichJob';
import { runJobIngestion } from '@/lib/ingestion/syncJobs';
import { syncReason } from '@/lib/syncReason';
import { GET as syncOneSource } from '@/app/api/cron/sync-jobs/[source]/route';
import type { AdapterResult, JobSourceAdapter, NormalizedJob } from '@/lib/sources/types';

const runId = crypto.randomUUID().slice(0, 8);
const HOUR = 60 * 60 * 1000;
const sources: string[] = [];
const rates = { rates: { USD: 85, INR: 1 }, fixingDate: '2026-12-01', fetchedAtMs: Date.now(), source: 'db_cache' as const };
const lock = { acquireAdvisoryLock: async () => true, releaseAdvisoryLock: async () => {} };

const listing = (source: string, id: string, company: string, extra: Partial<NormalizedJob> = {}): NormalizedJob => ({
  sourceId: '', sourceName: source, sourceJobId: id, jobTitle: `Engineer ${id}`, companyName: company,
  country: 'India', countryCode: 'IN', city: 'Pune', location: 'Pune, India', remoteStatus: 'hybrid',
  salaryDisclosed: false, experienceRequired: '', educationRequired: '', skills: [], jobType: 'full-time',
  jobDescription: 'Build things', sourceUrl: `https://example.com/${id}`, applicationUrl: `https://example.com/${id}`,
  postedDate: new Date(), lastChecked: new Date(), lastSeenAt: new Date(), language: 'en',
  visaSponsorship: false, isStartup: false, isExpired: false, ...extra
});

/** Creates a source holding open jobs last seen the given number of hours ago. */
async function seed(label: string, open: [id: string, company: string, hoursAgo: number][]) {
  const name = `${label}_${runId}`;
  sources.push(name);
  const source = await prisma.jobSource.create({ data: { name } });
  for (const [id, company, hoursAgo] of open) {
    const seen = new Date(Date.now() - hoursAgo * HOUR);
    await prisma.job.create({
      data: {
        job_id: `${name}_${id}`, sourceId: source.id, sourceJobId: id, job_title: `Engineer ${id}`, company_name: company,
        country: 'India', country_code: 'IN', city: 'Pune', location: 'Pune, India', remote_status: 'hybrid',
        salary_disclosed: false, salary_currency: 'INR', salary_period: 'not_disclosed', exchange_rate_date: '2026-12-01',
        experience_required: '', education_required: '', skills: [], job_type: 'full-time', job_description: 'Old', language: 'en', visa_sponsorship: false,
        source_name: name, application_url: `https://example.com/${id}`, posted_date: seen, last_checked: seen, lastSeenAt: seen
      }
    });
  }
  const stillOpen = async () =>
    (await prisma.job.findMany({ where: { sourceId: source.id, is_expired: false }, orderBy: { sourceJobId: 'asc' } })).map(job => job.sourceJobId);
  const adapter = (result: (sourceId: string) => AdapterResult): JobSourceAdapter => ({
    name, baseUrl: 'https://example.com', fetchAndNormalize: async ({ sourceId }) => result(sourceId)
  });
  return { name, stillOpen, adapter };
}

describe('job sync clean-up, time limits and reasons', () => {
  afterAll(async () => {
    await prisma.syncRun.deleteMany({ where: { sourceName: { in: sources } } });
    await prisma.job.deleteMany({ where: { source_name: { in: sources } } });
    await prisma.jobSource.deleteMany({ where: { name: { in: sources } } });
    await prisma.$disconnect();
  });

  it('closes jobs of healthy companies when another company could not be read', async () => {
    const s = await seed('Missed', [
      ['closed', 'GoodCo', 48], ['listed', 'GoodCo', 48], ['brieflyDown', 'DownCo', 48], ['longGone', 'DownCo', 96]
    ]);
    const summary = await runJobIngestion({
      ...lock, ratesSnapshot: rates,
      adapters: [s.adapter(sourceId => ({
        jobs: [listing(s.name, 'listed', 'GoodCo', { sourceId }), listing(s.name, 'new', 'GoodCo', { sourceId })],
        warnings: ['Lever: DownCo (downco) responded 404'], missedCompanies: ['DownCo']
      }))]
    });
    expect(summary.sources[0]).toMatchObject({ status: 'PARTIAL', expired: 2 });
    expect(await s.stillOpen()).toEqual(['brieflyDown', 'listed', 'new']);
  });

  it('keeps clean-up paused when a source cannot say which companies it missed', async () => {
    const s = await seed('Unknown', [['old', 'GoodCo', 48]]);
    await runJobIngestion({
      ...lock, ratesSnapshot: rates,
      adapters: [s.adapter(sourceId => ({ jobs: [listing(s.name, 'new', 'GoodCo', { sourceId })], warnings: ['something broke'] }))]
    });
    expect(await s.stillOpen()).toEqual(['new', 'old']);
  });

  it('keeps a job open when it is still listed but could not be saved', async () => {
    const s = await seed('Unsaved', [['bad', 'GoodCo', 48], ['closed', 'GoodCo', 48]]);
    const summary = await runJobIngestion({
      ...lock, ratesSnapshot: rates,
      adapters: [s.adapter(sourceId => ({
        jobs: [
          listing(s.name, 'bad', 'GoodCo', { sourceId, jobTitle: 'Broken \0 title' }),
          listing(s.name, 'good', 'GoodCo', { sourceId })
        ],
        warnings: [], missedCompanies: []
      }))]
    });
    expect(summary.sources[0]).toMatchObject({ status: 'PARTIAL', skipped: 1, expired: 1 });
    expect(await s.stillOpen()).toEqual(['bad', 'good']);
  });

  it('records why a source was not started when time is short', async () => {
    const s = await seed('Late', [['old', 'GoodCo', 48]]);
    const summary = await runJobIngestion({
      ...lock, ratesSnapshot: rates, timeBudgetMs: 1000,
      adapters: [s.adapter(() => { throw new Error('must not be called'); })]
    });
    expect(summary.sources[0].status).toBe('FAILED');
    const run = await prisma.syncRun.findFirst({ where: { sourceName: s.name } });
    expect(run).toMatchObject({ status: 'FAILED', errorMessage: expect.stringContaining('ran out of time') });
    expect(run?.finishedAt).not.toBeNull();
    expect(await s.stillOpen()).toEqual(['old']);
  });

  it('at the time limit, closes jobs that are gone and keeps jobs still waiting to be saved', async () => {
    const s = await seed('Slow', [['gone', 'GoodCo', 48], ['waiting', 'GoodCo', 48]]);
    const realNow = Date.now;
    try {
      const summary = await runJobIngestion({
        ...lock, ratesSnapshot: rates, timeBudgetMs: 60_000,
        adapters: [s.adapter(sourceId => {
          Date.now = () => realNow() + 61_000;
          return { jobs: ['new', 'waiting'].map(id => listing(s.name, id, 'GoodCo', { sourceId, jobTitle: 'New title' })), warnings: [], missedCompanies: [] };
        })]
      });
      expect(summary.sources[0]).toMatchObject({ status: 'PARTIAL', skipped: 2, expired: 1 });
      expect(summary.sources[0].warnings[0]).toContain('2 of 2 jobs were not saved');
    } finally {
      Date.now = realNow;
    }
    expect(await s.stillOpen()).toEqual(['waiting']);
  });

  it('never stores half an emoji at the description limit', () => {
    const cut = enrichNormalizedJob(listing('x', '1', 'GoodCo', { jobDescription: 'a'.repeat(5999) + '😀 more' })).jobDescription;
    expect(cut).toBe('a'.repeat(5999));
  });

  it('keeps the single-source schedule behind the cron secret and known sources', async () => {
    const before = process.env.CRON_SECRET;
    process.env.CRON_SECRET = 'sync-test-secret';
    try {
      const call = (source: string, secret: string) => syncOneSource(
        new NextRequest(`http://localhost/api/cron/sync-jobs/${source}`, { headers: { authorization: `Bearer ${secret}` } }),
        { params: Promise.resolve({ source }) }
      );
      expect((await call('adzuna', 'wrong')).status).toBe(401);
      expect((await call('nope', 'sync-test-secret')).status).toBe(400);
    } finally {
      if (before === undefined) delete process.env.CRON_SECRET;
      else process.env.CRON_SECRET = before;
    }
  });

  it('explains stored sync messages in plain words', () => {
    expect(syncReason(null)).toBe('');
    expect(syncReason('Marked failed after exceeding execution window')).toBe('Ran out of time and was stopped before finishing');
    expect(syncReason('Lever: Failed Paytm: Request timed out after 15000ms | Lever: Anyscale (anyscale) responded 404'))
      .toBe('Lever: Failed Paytm: Request timed out after 15000ms. Anyscale: job board not found (404)');
    expect(syncReason('DB Error on job abc-1: \nInvalid `prisma.job.upsert()` invocation:\n\n\nunexpected end of hex escape'))
      .toBe('Could not save job abc-1: unexpected end of hex escape');
    expect(syncReason('a | b | c | d | e')).toBe('a. b. c. And 2 more');
  });
});
