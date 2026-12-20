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
import {
  detectVisaSponsorship,
  enrichNormalizedJob,
  inferExperienceRequirement
} from '@/lib/ingestion/enrichJob';
import { inferMappedLocation, inferRemoteStatus } from '@/lib/sources/locationMapper';
import { doesJobMatchUserPreferences } from '@/lib/alerts/jobMatcher';
import { dispatchTelegramAlertsForJobs } from '@/lib/alerts/dispatchTelegramAlerts';
import { computeBoardJobsHash, pollWatchedBoardsBatch } from '@/lib/monitors/boardPoller';
import { computeJobSkillGap, computeResumeReadiness } from '@/lib/resume/readinessAudit';
import { POST as postProfile, GET as getProfile } from '@/app/api/user/profile/route';
import { PUT as putPreferences } from '@/app/api/user/preferences/route';
import { POST as postApplication, PATCH as patchApplication } from '@/app/api/user/applications/route';

describe('Startup Pillars: Enrichment, Board Monitor + Telegram Alerts, and Campus Readiness', () => {
  const runId = crypto.randomUUID().slice(0, 8);
  const email = `test_wedges_${runId}@example.com`;
  const tgChatId = `99${Math.floor(1000000 + Math.random() * 8999999)}`;
  const boardToken = `wedge_mock_${runId}`;
  const boardUrl = `https://jobs.ashbyhq.com/${boardToken}`;
  let userId = '';
  let watchedBoardId = '';
  const createdJobIds: string[] = [];

  beforeAll(async () => {
    const user = await prisma.user.create({
      data: {
        email,
        name: 'Campus Grad',
        telegramChatId: tgChatId,
        github: 'https://github.com/campus-grad',
        linkedin: 'https://linkedin.com/in/campus-grad',
        phone: '+91 9876500000',
        resumeParsedText: [
          'Campus Grad',
          'Education: B.Tech CSE 2026 CGPA 8.9',
          'Experience & Projects: Built Next.js and TypeScript job portal serving 500+ students with 40% faster search.',
          'Skills: TypeScript, React, Next.js, Node.js, PostgreSQL, Git'
        ].join('\n'),
        preferences: {
          create: {
            targetRoles: ['Graduate Software Engineer', 'Full Stack Developer'],
            preferredCities: ['Bengaluru', 'Tokyo'],
            workModes: ['remote', 'hybrid'],
            experienceLevel: 'graduate',
            alertsEnabled: true,
            visaOnly: false
          }
        }
      }
    });
    userId = user.id;

    // Seed an enabled mock board so oldest-first poll picks it deterministically when given a far-past timestamp
    const existingBoards = await prisma.watchedBoard.count();
    if (existingBoards === 0) {
      await prisma.watchedBoard.create({
        data: {
          companyName: `MockStartup_${runId}`,
          website: 'mockstartup.example.com',
          atsType: 'ashby',
          boardToken,
          boardUrl,
          countryHint: 'Japan',
          tier: 1,
          isStartup: true,
          enabled: true,
          lastPolledAt: new Date(0)
        }
      }).then(b => {
        watchedBoardId = b.id;
      });
    } else {
      const board = await prisma.watchedBoard.create({
        data: {
          companyName: `MockStartup_${runId}`,
          website: 'mockstartup.example.com',
          atsType: 'ashby',
          boardToken,
          boardUrl,
          countryHint: 'Japan',
          tier: 1,
          isStartup: true,
          enabled: true,
          lastPolledAt: new Date(1)
        }
      });
      watchedBoardId = board.id;
    }
  });

  afterAll(async () => {
    if (userId) {
      await prisma.jobAlertDelivery.deleteMany({ where: { userId } });
      await prisma.applicationRecord.deleteMany({ where: { userId } });
      await prisma.userPreference.deleteMany({ where: { userId } });
      await prisma.user.deleteMany({ where: { id: userId } });
    }
    if (watchedBoardId) {
      await prisma.watchedBoard.deleteMany({ where: { id: watchedBoardId } });
    }
    if (createdJobIds.length > 0) {
      await prisma.job.deleteMany({ where: { job_id: { in: createdJobIds } } });
    }
    await prisma.$disconnect();
  });

  it('enriches visa sponsorship, rejects negative sponsorship clauses, infers graduate experience, and maps countries', () => {
    expect(detectVisaSponsorship('Backend Engineer', 'We offer full visa sponsorship & relocation package to Tokyo.')).toBe(true);
    expect(detectVisaSponsorship('Backend Engineer', 'Must be authorized to work without visa sponsorship; citizens only.')).toBe(false);

    expect(inferExperienceRequirement('Graduate Software Engineer', '0-1 years building APIs')).toBe('0 years (Graduate / Fresher)');
    expect(inferExperienceRequirement('Software Engineering Intern', 'Summer internship')).toBe('0 years (Intern / Co-Op)');
    expect(inferExperienceRequirement('Senior Staff Engineer', 'Architect distributed systems')).toBe('5+ years (Senior)');

    const enriched = enrichNormalizedJob({
      sourceId: 'src_1',
      sourceName: 'Ashby',
      sourceJobId: 'j1',
      jobTitle: 'Graduate Backend Engineer',
      companyName: 'Linear',
      country: 'Netherlands',
      countryCode: 'NL',
      city: 'Amsterdam',
      location: 'Amsterdam, Netherlands',
      remoteStatus: 'hybrid',
      salaryDisclosed: false,
      experienceRequired: 'Experience Required',
      educationRequired: 'B.Tech',
      skills: [],
      jobType: 'full-time',
      jobDescription: '<p>Build Node.js, TypeScript and PostgreSQL services with EU Blue Card visa sponsorship.</p>',
      sourceUrl: 'https://example.com/j1',
      applicationUrl: 'https://example.com/j1',
      postedDate: new Date(),
      lastChecked: new Date(),
      lastSeenAt: new Date(),
      language: 'en',
      visaSponsorship: false,
      isStartup: true,
      isExpired: false
    });

    expect(enriched.visaSponsorship).toBe(true);
    expect(enriched.experienceRequired).toBe('0 years (Graduate / Fresher)');
    expect(enriched.skills).toEqual(expect.arrayContaining(['TypeScript', 'Node.js', 'PostgreSQL']));

    expect(inferMappedLocation('Tokyo, Japan').countryCode).toBe('JP');
    expect(inferMappedLocation('Bengaluru, India').country).toBe('India');
    expect(inferRemoteStatus('Berlin', 'Hybrid role')).toBe('hybrid');
  });

  it('matches job alert preferences and dispatches deduplicated Telegram alerts', async () => {
    const gradMatch = doesJobMatchUserPreferences(
      {
        job_id: `alert_grad_${runId}`,
        job_title: 'Graduate Software Engineer',
        company_name: 'Linear',
        country: 'Japan',
        location: 'Tokyo, Japan',
        remote_status: 'hybrid',
        experience_required: '0 years (Graduate / Fresher)',
        visa_sponsorship: true,
        salary_inr_min: 3500000,
        salary_inr_max: 4800000
      },
      {
        targetRoles: ['Graduate Software Engineer'],
        preferredCities: ['Tokyo'],
        workModes: ['remote', 'hybrid'],
        experienceLevel: 'graduate',
        alertsEnabled: true,
        visaOnly: true
      }
    );
    expect(gradMatch.matches).toBe(true);

    const seniorRejected = doesJobMatchUserPreferences(
      {
        job_id: `alert_sr_${runId}`,
        job_title: 'Senior Staff Engineer',
        company_name: 'Linear',
        country: 'Japan',
        location: 'Tokyo',
        remote_status: 'remote',
        experience_required: '5+ years (Senior)',
        visa_sponsorship: true
      },
      {
        targetRoles: ['Software Engineer'],
        preferredCities: [],
        workModes: ['remote'],
        experienceLevel: 'graduate'
      }
    );
    expect(seniorRejected.matches).toBe(false);

    const sentPayloads: { chat_id: string; text: string }[] = [];
    const mockFetch = vi.fn(async (_url: RequestInfo | URL, init?: RequestInit) => {
      sentPayloads.push(JSON.parse(String(init?.body || '{}')));
      return new Response(JSON.stringify({ ok: true }), { status: 200 });
    }) as typeof fetch;

    const jobItem = {
      job_id: `sta_alert_test_${runId}`,
      job_title: 'Graduate Software Engineer',
      company_name: `MockStartup_${runId}`,
      country: 'Japan',
      location: 'Tokyo, Japan',
      remote_status: 'hybrid',
      experience_required: '0 years (Graduate / Fresher)',
      visa_sponsorship: true,
      salary_inr_min: 4000000,
      salary_inr_max: 5000000
    };

    const firstPass = await dispatchTelegramAlertsForJobs([jobItem], {
      botToken: 'mock_tg_token',
      fetchImpl: mockFetch
    });
    expect(firstPass.alertsSent).toBeGreaterThanOrEqual(1);
    expect(sentPayloads.some(p => p.chat_id === tgChatId && String(p.text).includes('Graduate Software Engineer'))).toBe(true);

    // Second run with exact same job must deduplicate and send 0 duplicates to our user
    const beforeCount = sentPayloads.length;
    const secondPass = await dispatchTelegramAlertsForJobs([jobItem], {
      botToken: 'mock_tg_token',
      fetchImpl: mockFetch
    });
    expect(secondPass.skippedDuplicate).toBeGreaterThanOrEqual(1);
    expect(sentPayloads.slice(beforeCount).some(p => p.chat_id === tgChatId)).toBe(false);

    const retryJob = { ...jobItem, job_id: `retry_alert_${runId}` };
    const failedAt = new Date();
    const unavailable = vi.fn(async () => Response.json({ ok: false }, { status: 503 }));
    const failed = await dispatchTelegramAlertsForJobs([retryJob], {
      botToken: 'mock_tg_token', fetchImpl: unavailable, now: failedAt
    });
    expect(failed.alertsSent).toBe(0);
    const pending = await prisma.jobAlertDelivery.findFirstOrThrow({ where: { userId, jobId: retryJob.job_id } });
    expect(pending).toMatchObject({ status: 'PENDING', sentAt: null, attempts: 1 });
    const retried = await dispatchTelegramAlertsForJobs([retryJob], {
      botToken: 'mock_tg_token', fetchImpl: mockFetch, now: new Date(failedAt.getTime() + 61_000)
    });
    expect(retried.alertsSent).toBeGreaterThanOrEqual(1);
    expect(await prisma.jobAlertDelivery.findUnique({ where: { id: pending.id } })).toMatchObject({ status: 'SENT', attempts: 2 });
  });

  it('polls WatchedBoard batches via Ashby API, skips unchanged hash, and inserts new jobs safely', async () => {
    const ashbyJobId = `ash_${runId}_01`;
    const dbExpectedJobId = `sta_ashby_${boardToken}_${ashbyJobId}`;
    createdJobIds.push(dbExpectedJobId);

    const mockFetch = vi.fn(async (input: RequestInfo | URL) => {
      const url = String(input);
      if (url.includes(`job-board/${boardToken}`)) {
        return new Response(
          JSON.stringify({
            jobs: [
              {
                id: ashbyJobId,
                title: 'Graduate Full Stack Engineer',
                location: 'Tokyo, Japan',
                isRemote: true,
                jobUrl: `https://jobs.ashbyhq.com/${boardToken}/${ashbyJobId}`,
                descriptionPlain: 'Seeking graduate TypeScript React Node.js developer with visa sponsorship.'
              }
            ]
          }),
          { status: 200 }
        );
      }
      return new Response('{}', { status: 404 });
    }) as typeof fetch;

    const hashA = computeBoardJobsHash([
      { id: ashbyJobId, title: 'Graduate Full Stack Engineer', url: 'u', location: 'Tokyo, Japan', atsType: 'ashby' }
    ]);
    const hashB = computeBoardJobsHash([
      { id: ashbyJobId, title: 'Graduate Full Stack Engineer', url: 'u', location: 'Tokyo, Japan', atsType: 'ashby' }
    ]);
    expect(hashA).toBe(hashB);

    const pollRes1 = await pollWatchedBoardsBatch({
      batchSize: 1,
      boardIds: [watchedBoardId],
      fetchImpl: mockFetch,
      sendAlerts: false,
      acquireAdvisoryLock: async () => true,
      releaseAdvisoryLock: async () => {}
    });
    expect(pollRes1.status).toBe('completed');
    expect(pollRes1.boardsPolled).toBe(1);
    expect(pollRes1.newlyCreatedJobs).toBe(1);

    const createdJob = await prisma.job.findUnique({ where: { job_id: dbExpectedJobId } });
    expect(createdJob).not.toBeNull();
    expect(createdJob?.visa_sponsorship).toBe(true);
    expect(createdJob?.country).toBe('Japan');

    // Second poll with oldest lastPolledAt bumped earlier won't re-upsert when contentHash matches
    await prisma.watchedBoard.update({
      where: { id: watchedBoardId },
      data: { lastPolledAt: new Date(0) }
    });
    const pollRes2 = await pollWatchedBoardsBatch({
      batchSize: 1,
      boardIds: [watchedBoardId],
      fetchImpl: mockFetch,
      sendAlerts: false,
      acquireAdvisoryLock: async () => true,
      releaseAdvisoryLock: async () => {}
    });
    expect(pollRes2.boardsSkippedUnchanged).toBe(1);
    expect(pollRes2.jobsUpserted).toBe(0);

    const checkedJob = await prisma.job.findUniqueOrThrow({ where: { job_id: dbExpectedJobId } });
    const checksAt = new Date(checkedJob.last_checked.getTime() + 3_600_000);
    const pollOptions = {
      batchSize: 1, boardIds: [watchedBoardId], sendAlerts: false,
      acquireAdvisoryLock: async () => true, releaseAdvisoryLock: async () => {}
    };
    await pollWatchedBoardsBatch({ ...pollOptions, now: checksAt, fetchImpl: mockFetch });
    expect(await prisma.job.findUniqueOrThrow({ where: { job_id: dbExpectedJobId } }))
      .toMatchObject({ is_expired: false, last_checked: checksAt });

    const failedPoll = await pollWatchedBoardsBatch({
      ...pollOptions, fetchImpl: async () => new Response(null, { status: 503 })
    });
    expect(failedPoll.boardsFailed).toBe(1);
    expect(await prisma.job.findUniqueOrThrow({ where: { job_id: dbExpectedJobId } }))
      .toMatchObject({ is_expired: false, last_checked: checksAt });

    const emptyPoll = await pollWatchedBoardsBatch({
      ...pollOptions, fetchImpl: async () => Response.json({ jobs: [] })
    });
    expect(emptyPoll.jobsExpired).toBe(1);
    expect(await prisma.job.findUniqueOrThrow({ where: { job_id: dbExpectedJobId } })).toMatchObject({ is_expired: true });
  });

  it('computes Resume Readiness & job skill gap, persists campus fields and ON_CAMPUS driveType', async () => {
    mockAuth.mockResolvedValue({ user: { id: userId, email } });

    const profRes = await postProfile(
      new NextRequest('http://localhost/api/user/profile', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          collegeName: 'NIT Surathkal',
          degreeBranch: 'B.Tech CSE',
          graduationYear: 2026
        })
      })
    );
    expect(profRes.status).toBe(200);
    const profJson = await profRes.json();
    expect(profJson.user.collegeName).toBe('NIT Surathkal');
    expect(profJson.user.graduationYear).toBe(2026);
    expect(profJson.readinessReport.overallScore).toBeGreaterThanOrEqual(60);

    const getProfRes = await getProfile();
    expect(getProfRes.status).toBe(200);
    const getProfJson = await getProfRes.json();
    expect(getProfJson.readinessReport?.overallScore).toBe(profJson.readinessReport.overallScore);

    const prefRes = await putPreferences(
      new NextRequest('http://localhost/api/user/preferences', {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          alertsEnabled: false,
          visaOnly: true,
          experienceLevel: 'graduate'
        })
      })
    );
    expect(prefRes.status).toBe(200);
    const prefJson = await prefRes.json();
    expect(prefJson.preferences.alertsEnabled).toBe(false);
    expect(prefJson.preferences.visaOnly).toBe(true);

    // Campus drive tracking via POST + PATCH
    const createAppRes = await postApplication(
      new NextRequest('http://localhost/api/user/applications', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          company: 'Atlassian Campus',
          title: 'Graduate SDE',
          url: `https://example.com/campus-${runId}`,
          status: 'SUBMITTED',
          source: 'MANUAL',
          driveType: 'ON_CAMPUS'
        })
      })
    );
    expect(createAppRes.status).toBe(201);
    const createAppJson = await createAppRes.json();
    expect(createAppJson.application.driveType).toBe('ON_CAMPUS');

    const patchDriveRes = await patchApplication(
      new NextRequest('http://localhost/api/user/applications', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          id: createAppJson.application.id,
          driveType: 'GLOBAL'
        })
      })
    );
    expect(patchDriveRes.status).toBe(200);
    const patchDriveJson = await patchDriveRes.json();
    expect(patchDriveJson.application.driveType).toBe('GLOBAL');

    // Pure readiness & job skill gap checks
    const pureReport = computeResumeReadiness({
      resumeText: 'Projects: React TypeScript Node.js PostgreSQL app with 40% latency drop and CGPA 8.9.',
      targetRoles: ['Full Stack Developer'],
      hasGithub: true,
      hasLinkedin: true,
      hasPhone: true,
      hasEmail: true
    });
    expect(pureReport.matchedSkills).toEqual(expect.arrayContaining(['React', 'TypeScript', 'Node.js', 'PostgreSQL']));
    expect(pureReport.missingSkills).toContain('Docker');

    const gap = computeJobSkillGap(['TypeScript', 'React', 'Kubernetes'], 'Build Kubernetes clusters', 'React TypeScript developer');
    expect(gap.hasResume).toBe(true);
    expect(gap.matchedSkills).toEqual(expect.arrayContaining(['TypeScript', 'React']));
    expect(gap.missingSkills).toContain('Kubernetes');
    expect(gap.matchPercent).toBe(67);
  });
});
