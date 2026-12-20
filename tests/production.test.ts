import type { S3Client } from '@aws-sdk/client-s3';
import crypto from 'crypto';
import { describe, it, expect, beforeAll, afterAll, vi } from 'vitest';
import { NextRequest } from 'next/server';
import { PDFDocument, StandardFonts } from 'pdf-lib';

const { mockAuth } = vi.hoisted(() => ({
  mockAuth: vi.fn()
}));

vi.mock('@/auth', () => ({
  auth: mockAuth
}));

import { prisma } from '@/lib/prisma';
import { generateRunnerApiKey } from '@/lib/runnerAuth';
import { GET as getRunnerAtsConfig } from '@/app/api/runner/ats-config/route';
import { POST as createApplication } from '@/app/api/user/applications/route';
import { POST as createQuestionChallenge } from '@/app/api/runner/question/route';
import { GET as pollChallenge } from '@/app/api/runner/2fa/[id]/route';
import { POST as telegramWebhook } from '@/app/api/telegram/webhook/route';
import { GET as getRunnerResume } from '@/app/api/runner/resume/route';
import { handleUserResumeUpload } from '@/lib/resume/processResumeUpload';
import { deleteAllUserR2Objects } from '@/lib/r2';
import { runJobIngestion } from '@/lib/ingestion/syncJobs';
import {
  clearForexMemoryCache,
  convertToINR,
  getExchangeRatesToInr
} from '@/lib/ingestion/forex';
import type { JobSourceAdapter } from '@/lib/sources/types';

describe('Production Reliability, Scaling & Client Safety Controls', () => {
  const runId = crypto.randomUUID().slice(0, 8);
  const originalEnv = { ...process.env };

  let userId = '';
  const userEmail = `prod_user_${runId}@example.com`;
  let runnerKey = '';
  const tgChatId = `99${runId.replace(/[^0-9]/g, '').slice(0, 7) || '1234567'}`;
  const createdSourceNames: string[] = [];
  const createdCurrencyCodes: string[] = [];

  beforeAll(async () => {
    process.env.FINGERPRINT_PEPPER = 'prod-test-pepper-secret';
    process.env.TELEGRAM_WEBHOOK_SECRET = 'prod_tg_webhook_secret_123';
    process.env.R2_ACCOUNT_ID = 'prod_test_r2_account';
    process.env.R2_ACCESS_KEY_ID = 'prod_test_r2_key';
    process.env.R2_SECRET_ACCESS_KEY = 'prod_test_r2_secret';
    process.env.R2_BUCKET_NAME = 'prod-test-bucket';

    const creds = generateRunnerApiKey();
    runnerKey = creds.plaintextKey;

    const user = await prisma.user.create({
      data: {
        email: userEmail,
        emailVerified: new Date(),
        name: 'Production Test Candidate',
        runnerApiKeyHash: creds.keyHash,
        telegramChatId: tgChatId,
        tosAcceptedAt: new Date(),
        automationConsentGivenAt: new Date()
      }
    });
    userId = user.id;

    mockAuth.mockImplementation(async () => ({
      user: { id: userId, email: userEmail, name: 'Production Test Candidate' }
    }));
  });

  afterAll(async () => {
    process.env = { ...originalEnv };
    await prisma.twoFactorChallenge.deleteMany({ where: { userId } });
    await prisma.applicationRecord.deleteMany({ where: { userId } });
    await prisma.rateLimitBucket.deleteMany({
      where: { key: { contains: userId } }
    });
    if (createdSourceNames.length > 0) {
      await prisma.syncRun.deleteMany({ where: { sourceName: { in: createdSourceNames } } });
      await prisma.job.deleteMany({ where: { source_name: { in: createdSourceNames } } });
      await prisma.jobSource.deleteMany({ where: { name: { in: createdSourceNames } } });
    }
    if (createdCurrencyCodes.length > 0) {
      await prisma.exchangeRate.deleteMany({ where: { currency: { in: createdCurrencyCodes } } });
    }
    if (userId) {
      await prisma.user.deleteMany({ where: { id: userId } });
    }
    await prisma.$disconnect();
  });

  it('FIX 1: serves remote ATS config with ETag, 304 Not Modified, and minRunnerVersion updateRequired flag', async () => {
    const unauth = await getRunnerAtsConfig(
      new NextRequest('http://localhost/api/runner/ats-config')
    );
    expect(unauth.status).toBe(401);

    const res1 = await getRunnerAtsConfig(
      new NextRequest('http://localhost/api/runner/ats-config', {
        headers: {
          Authorization: `Bearer ${runnerKey}`,
          'x-runner-version': '1.0.0'
        }
      })
    );
    expect(res1.status).toBe(200);
    const etag = res1.headers.get('etag');
    expect(etag).toBeTruthy();
    expect(res1.headers.get('cache-control')).toContain('max-age=300');

    const body1 = await res1.json();
    expect(body1.version).toBeTruthy();
    expect(body1.updateRequired).toBe(false);
    expect(body1.engines.greenhouse).toBeDefined();
    expect(body1.engines.lever).toBeDefined();
    expect(body1.engines.ashby).toBeDefined();
    expect(body1.engines.workday).toBeDefined();
    expect(body1.engines.stripe).toBeDefined();

    // Conditional ETag -> 304 Not Modified
    const res304 = await getRunnerAtsConfig(
      new NextRequest('http://localhost/api/runner/ats-config', {
        headers: {
          Authorization: `Bearer ${runnerKey}`,
          'if-none-match': etag!
        }
      })
    );
    expect(res304.status).toBe(304);

    // Outdated runner -> updateRequired: true
    const outdated = await getRunnerAtsConfig(
      new NextRequest('http://localhost/api/runner/ats-config', {
        headers: {
          Authorization: `Bearer ${runnerKey}`,
          'x-runner-version': '0.1.0'
        }
      })
    );
    expect(outdated.status).toBe(200);
    expect((await outdated.json()).updateRequired).toBe(true);
  });

  it('FIX 2: stores NEEDS_REVIEW with failureReason without burning 15/day quota, and supports Telegram QUESTION relay', async () => {
    // 1. NEEDS_REVIEW must NOT increment quota
    const reviewReq = new NextRequest('http://localhost/api/user/applications', {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${runnerKey}`,
        'Content-Type': 'application/json'
      },
      body: JSON.stringify({
        company: 'Stripe',
        title: 'Backend Engineer',
        url: `https://boards.greenhouse.io/stripe/jobs/${runId}-review`,
        status: 'NEEDS_REVIEW',
        failureReason: 'Mandatory unfilled field or Turnstile CAPTCHA'
      })
    });
    const reviewRes = await createApplication(reviewReq);
    expect(reviewRes.status).toBe(201);
    const reviewJson = await reviewRes.json();
    expect(reviewJson.application.status).toBe('NEEDS_REVIEW');
    expect(reviewJson.application.failureReason).toContain('CAPTCHA');
    expect(reviewJson.dailyQuota.used).toBe(0);

    // 2. Confirmed SUBMITTED consumes quota by 1
    const subReq = new NextRequest('http://localhost/api/user/applications', {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${runnerKey}`,
        'Content-Type': 'application/json'
      },
      body: JSON.stringify({
        company: 'Stripe',
        title: 'Backend Engineer Verified',
        url: `https://boards.greenhouse.io/stripe/jobs/${runId}-submitted`,
        status: 'SUBMITTED',
        finalScreenshot: `proofs/${userId}/${runId}/final.png`
      })
    });
    const subRes = await createApplication(subReq);
    expect(subRes.status).toBe(201);
    const subJson = await subRes.json();
    expect(subJson.application.status).toBe('SUBMITTED');
    expect(subJson.dailyQuota.used).toBe(1);

    // 3. Unknown factual question relay through Telegram webhook -> consumed & zeroized
    const origBot = process.env.TELEGRAM_BOT_TOKEN;
    delete process.env.TELEGRAM_BOT_TOKEN;
    const qCreateRes = await createQuestionChallenge(
      new NextRequest('http://localhost/api/runner/question', {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${runnerKey}`,
          'Content-Type': 'application/json'
        },
        body: JSON.stringify({
          tabId: `tab_${runId}`,
          company: 'Datadog',
          jobTitle: 'SWE Intern',
          questionLabel: 'What is your current GPA?'
        })
      })
    );
    expect(qCreateRes.status).toBe(201);
    const qCreated = await qCreateRes.json();
    expect(qCreated.challengeType).toBe('QUESTION');

    const webhookRes = await telegramWebhook(
      new NextRequest('http://localhost/api/telegram/webhook', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'x-telegram-bot-api-secret-token': 'prod_tg_webhook_secret_123'
        },
        body: JSON.stringify({
          message: {
            chat: { id: tgChatId },
            text: '3.92 / 4.0'
          }
        })
      })
    );
    expect(webhookRes.status).toBe(200);
    expect((await webhookRes.json()).status).toBe('ANSWERED');

    const pollRes = await pollChallenge(
      new NextRequest(`http://localhost/api/runner/2fa/${qCreated.challengeId}`, {
        headers: { Authorization: `Bearer ${runnerKey}` }
      }),
      { params: Promise.resolve({ id: qCreated.challengeId }) }
    );
    expect(pollRes.status).toBe(200);
    const pollJson = await pollRes.json();
    expect(pollJson.status).toBe('ANSWERED');
    expect(pollJson.answer).toBe('3.92 / 4.0');

    const dbRow = await prisma.twoFactorChallenge.findUnique({
      where: { id: qCreated.challengeId }
    });
    expect(dbRow?.status).toBe('CONSUMED');
    expect(dbRow?.code).toBeNull();
    process.env.TELEGRAM_BOT_TOKEN = origBot;
  });

  it('FIX 4: enforces advisory lock concurrency skip & per-adapter circuit-breaker expiration', async () => {
    const adapterNameFail = `ProdFailSource_${runId}`;
    const adapterNameCircuit = `ProdCircuitSource_${runId}`;
    const adapterNameHealthy = `ProdHealthySource_${runId}`;
    createdSourceNames.push(adapterNameFail, adapterNameCircuit, adapterNameHealthy);

    const staticForex = {
      rates: { USD: 85.0, INR: 1.0 },
      fixingDate: '2026-12-01',
      fetchedAtMs: Date.now(),
      source: 'db_cache' as const
    };

    // 1. Overlapping cron call with advisory lock busy -> skipped_already_running
    const skippedRes = await runJobIngestion({
      adapters: [],
      ratesSnapshot: staticForex,
      acquireAdvisoryLock: async () => false,
      releaseAdvisoryLock: async () => {}
    });
    expect(skippedRes.status).toBe('skipped_already_running');

    // Seed 10 stale active jobs for Failing source and Circuit source
    const oldDate = new Date(Date.now() - 72 * 60 * 60 * 1000);
    const seedSourceAndJobs = async (srcName: string, count: number) => {
      const src = await prisma.jobSource.create({ data: { name: srcName } });
      for (let i = 0; i < count; i++) {
        await prisma.job.create({
          data: {
            job_id: `${srcName.toLowerCase()}_${i}`,
            sourceId: src.id,
            sourceJobId: `ext_${i}`,
            job_title: `Engineer ${i}`,
            company_name: 'MockCo',
            country: 'India',
            country_code: 'IN',
            city: 'Bengaluru',
            location: 'Bengaluru, India',
            remote_status: 'hybrid',
            salary_disclosed: false,
            salary_currency: 'INR',
            salary_period: 'not_disclosed',
            exchange_rate_date: '2026-12-01',
            experience_required: '0-2 years',
            education_required: 'B.Tech',
            skills: [],
            job_type: 'full-time',
            job_description: 'Desc',
            source_name: srcName,
            application_url: `https://example.com/${srcName}/${i}`,
            posted_date: oldDate,
            last_checked: oldDate,
            lastSeenAt: oldDate,
            language: 'en',
            visa_sponsorship: false,
            is_expired: false
          }
        });
      }
      return src;
    };

    const failSrc = await seedSourceAndJobs(adapterNameFail, 5);
    const circuitSrc = await seedSourceAndJobs(adapterNameCircuit, 10);
    const healthySrc = await seedSourceAndJobs(adapterNameHealthy, 10);

    const failAdapter: JobSourceAdapter = {
      name: adapterNameFail,
      baseUrl: 'https://fail.example.com',
      async fetchAndNormalize() {
        throw new Error('Upstream 503 outage');
      }
    };

    const circuitAdapter: JobSourceAdapter = {
      name: adapterNameCircuit,
      baseUrl: 'https://circuit.example.com',
      async fetchAndNormalize({ sourceId, fetchedAt }) {
        // Return only 2 out of 10 active jobs (< 30% floor) -> circuit breaker must skip expiration!
        return {
          warnings: [],
          jobs: [0, 1].map(idx => ({
            sourceId,
            sourceName: adapterNameCircuit,
            sourceJobId: `ext_${idx}`,
            jobTitle: `Engineer ${idx}`,
            companyName: 'MockCo',
            country: 'India',
            countryCode: 'IN',
            city: 'Bengaluru',
            location: 'Bengaluru',
            remoteStatus: 'hybrid',
            salaryDisclosed: false,
            experienceRequired: '0-2y',
            educationRequired: 'BS',
            skills: [],
            jobType: 'full-time',
            jobDescription: 'Updated',
            sourceUrl: `https://example.com/${idx}`,
            applicationUrl: `https://example.com/${adapterNameCircuit}/${idx}`,
            postedDate: fetchedAt,
            lastChecked: fetchedAt,
            lastSeenAt: fetchedAt,
            language: 'en',
            visaSponsorship: false,
            isStartup: false,
            isExpired: false
          }))
        };
      }
    };

    const healthyAdapter: JobSourceAdapter = {
      name: adapterNameHealthy,
      baseUrl: 'https://healthy.example.com',
      async fetchAndNormalize({ sourceId, fetchedAt }) {
        // Return 7 out of 10 active jobs (>= 30% floor) -> only the 3 missing stale jobs expire
        return {
          warnings: [],
          jobs: [0, 1, 2, 3, 4, 5, 6].map(idx => ({
            sourceId,
            sourceName: adapterNameHealthy,
            sourceJobId: `ext_${idx}`,
            jobTitle: `Engineer ${idx}`,
            companyName: 'MockCo',
            country: 'India',
            countryCode: 'IN',
            city: 'Bengaluru',
            location: 'Bengaluru',
            remoteStatus: 'hybrid',
            salaryDisclosed: false,
            experienceRequired: '0-2y',
            educationRequired: 'BS',
            skills: [],
            jobType: 'full-time',
            jobDescription: 'Refreshed',
            sourceUrl: `https://example.com/${idx}`,
            applicationUrl: `https://example.com/${adapterNameHealthy}/${idx}`,
            postedDate: fetchedAt,
            lastChecked: fetchedAt,
            lastSeenAt: fetchedAt,
            language: 'en',
            visaSponsorship: false,
            isStartup: false,
            isExpired: false
          }))
        };
      }
    };

    const summary = await runJobIngestion({
      adapters: [failAdapter, circuitAdapter, healthyAdapter],
      ratesSnapshot: staticForex,
      acquireAdvisoryLock: async () => true,
      releaseAdvisoryLock: async () => {}
    });

    expect(summary.sources.find(s => s.name === adapterNameFail)?.expired).toBe(0);
    expect(summary.sources.find(s => s.name === adapterNameFail)?.status).toBe('FAILED');
    expect(summary.sources.find(s => s.name === adapterNameCircuit)?.expired).toBe(0);
    expect(summary.sources.find(s => s.name === adapterNameCircuit)?.status).toBe('PARTIAL');
    expect(summary.sources.find(s => s.name === adapterNameHealthy)?.expired).toBe(3);
    expect(summary.sources.find(s => s.name === adapterNameHealthy)?.status).toBe('SUCCESS');

    expect(
      await prisma.job.count({ where: { sourceId: failSrc.id, is_expired: false } })
    ).toBe(5);
    expect(
      await prisma.job.count({ where: { sourceId: circuitSrc.id, is_expired: false } })
    ).toBe(10);
    expect(
      await prisma.job.count({ where: { sourceId: healthySrc.id, is_expired: false } })
    ).toBe(7);
  });

  it('FIX 6: fetches live Frankfurter v2 ECB rates, caches in ExchangeRate table, and falls back offline cleanly', async () => {
    createdCurrencyCodes.push('USD', 'EUR', 'INR');
    await prisma.exchangeRate.deleteMany({ where: { currency: { in: ['USD', 'EUR', 'INR'] } } });
    clearForexMemoryCache();

    const mockFrankfurterFetch = vi.fn(async () =>
      new Response(
        JSON.stringify([
          { date: '2026-12-01', base: 'INR', quote: 'USD', rate: 1 / 85.0 },
          { date: '2026-12-01', base: 'INR', quote: 'EUR', rate: 1 / 92.0 }
        ]),
        { status: 200, headers: { 'Content-Type': 'application/json' } }
      )
    );

    const live = await getExchangeRatesToInr({
      forceRefresh: true,
      fetchFn: mockFrankfurterFetch
    });
    expect(live.source).toBe('frankfurter_ecb');
    expect(live.fixingDate).toBe('2026-12-01');
    expect(live.rates.USD).toBeCloseTo(85.0, 2);

    const usdRow = await prisma.exchangeRate.findUnique({ where: { currency: 'USD' } });
    expect(usdRow?.rateToInr).toBeCloseTo(85.0, 2);

    const converted = await convertToINR(100000, 'USD', live);
    expect(converted.inrAmount).toBe(8500000);

    // Offline fallback without DB rows -> falls back to static dictionary safely
    await prisma.exchangeRate.deleteMany({ where: { currency: { in: ['USD', 'EUR', 'INR'] } } });
    clearForexMemoryCache();
    const offlineSnap = await getExchangeRatesToInr({
      forceRefresh: true,
      fetchFn: async () => {
        throw new Error('Network unreachable');
      }
    });
    expect(offlineSnap.source).toBe('static_fallback');
    expect((await convertToINR(100, 'USD', offlineSnap)).inrAmount).toBe(8450);
  });

  it('FIX 7: validates PDF magic header/size limits, uploads private R2 resume, serves signed runner GET URL, and cleans R2 prefixes on erasure', async () => {
    // 1. Fake .exe renamed to .pdf must fail with 400
    const fakeForm = new FormData();
    fakeForm.append(
      'resume',
      new File([Buffer.from('MZ\x90\x00FAKE_EXE_PAYLOAD')], 'resume.pdf', {
        type: 'application/pdf'
      })
    );
    const fakeRes = await handleUserResumeUpload(
      new NextRequest('http://localhost/api/user/resume', { method: 'POST', body: fakeForm })
    );
    expect(fakeRes.status).toBe(400);

    // 2. Oversized (> 5 MB) file must fail with 413
    const hugeBuf = Buffer.concat([Buffer.from('%PDF-1.4\n'), Buffer.alloc(5 * 1024 * 1024 + 64, 0x41)]);
    const hugeForm = new FormData();
    hugeForm.append('resume', new File([hugeBuf], 'huge.pdf', { type: 'application/pdf' }));
    const hugeRes = await handleUserResumeUpload(
      new NextRequest('http://localhost/api/user/resume', { method: 'POST', body: hugeForm })
    );
    expect(hugeRes.status).toBe(413);

    // 3. Valid minimal PDF built via pdf-lib -> uploaded to resumes/<userId>/resume.pdf & extracted
    const pdfDoc = await PDFDocument.create();
    const page = pdfDoc.addPage();
    const font = await pdfDoc.embedFont(StandardFonts.Helvetica);
    page.drawText(`Candidate Resume\n${userEmail}\nTypeScript React Node.js`, {
      x: 50,
      y: 700,
      font,
      size: 12
    });
    const pdfBytes = Buffer.from(await pdfDoc.save());

    const sentCommands: { cmd: string; input: { Prefix?: string; Key?: string } }[] = [];
    const mockR2Client = {
      send: async (command: { input: { Prefix?: string; Key?: string } }) => {
        const name = command?.constructor?.name || '';
        sentCommands.push({ cmd: name, input: command?.input });
        if (name === 'ListObjectsV2Command') {
          const prefix = command.input?.Prefix;
          return {
            Contents: prefix?.startsWith('proofs/')
              ? [{ Key: `proofs/${userId}/${runId}/final.png` }]
              : prefix?.startsWith('resumes/')
              ? [{ Key: `resumes/${userId}/resume.pdf` }]
              : [],
            IsTruncated: false
          };
        }
        return {};
      }
    };

    const validForm = new FormData();
    validForm.append('resume', new File([pdfBytes], 'candidate.pdf', { type: 'application/pdf' }));
    const okRes = await handleUserResumeUpload(
      new NextRequest('http://localhost/api/user/resume', { method: 'POST', body: validForm }),
      { r2Client: mockR2Client as unknown as Pick<S3Client, 'send'> }
    );
    expect(okRes.status).toBe(200);
    const okJson = await okRes.json();
    expect(okJson.resumeUrl).toBe(`resumes/${userId}/resume.pdf`);
    expect(okJson.resumeParsedText).toContain('TypeScript');
    expect(sentCommands.some(c => c.cmd === 'PutObjectCommand' && c.input?.Key === `resumes/${userId}/resume.pdf`)).toBe(true);

    // 4. GET /api/runner/resume returns short-lived presigned R2 GET URL
    const runnerResumeRes = await getRunnerResume(
      new NextRequest('http://localhost/api/runner/resume', {
        headers: { Authorization: `Bearer ${runnerKey}` }
      })
    );
    expect(runnerResumeRes.status).toBe(200);
    expect(runnerResumeRes.headers.get('cache-control')).toContain('no-store');
    const runnerResumeJson = await runnerResumeRes.json();
    expect(runnerResumeJson.objectKey).toBe(`resumes/${userId}/resume.pdf`);
    expect(runnerResumeJson.downloadUrl).toContain('https://');
    expect(runnerResumeJson.expiresInSeconds).toBe(300);

    // 5. Account R2 deletion removes BOTH proofs/<userId>/ and resumes/<userId>/
    const delSummary = await deleteAllUserR2Objects(userId, mockR2Client as unknown as Pick<S3Client, 'send'>);
    expect(delSummary.proofsDeleted).toBe(1);
    expect(delSummary.resumesDeleted).toBe(1);
    expect(delSummary.deletedCount).toBe(2);
  });
});
