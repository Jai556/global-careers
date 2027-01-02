import type { S3Client } from '@aws-sdk/client-s3';
import crypto from 'crypto';
import { describe, it, expect, beforeAll, afterAll, vi } from 'vitest';
import { NextRequest } from 'next/server';

const { mockAuth, mockChatReply } = vi.hoisted(() => ({
  mockAuth: vi.fn(),
  mockChatReply: vi.fn(async () => ({
    content: 'Mocked career reply',
    provider: 'gemini' as const,
    model: 'gemini-3.5-flash-lite'
  }))
}));

vi.mock('@/auth', () => ({
  auth: mockAuth
}));

vi.mock('@/lib/llmClient', () => ({
  generateJobChatReply: mockChatReply
}));

import { prisma } from '@/lib/prisma';
import { generateRunnerApiKey } from '@/lib/runnerAuth';
import { timingSafeSecretEqual, computeFingerprint } from '@/lib/security';
import { deleteAllUserProofs } from '@/lib/r2';
import { GET as getProfile, POST as postProfile } from '@/app/api/user/profile/route';
import { PUT as putPreferences } from '@/app/api/user/preferences/route';
import {
  GET as getCompanies,
  POST as postCompany,
  DELETE as deleteCompany
} from '@/app/api/user/companies/route';
import { GET as getApps, POST as postApp } from '@/app/api/user/applications/route';
import { GET as getAppProofs } from '@/app/api/user/applications/[id]/proofs/route';
import { GET as getViews, POST as postView } from '@/app/api/user/views/route';
import { POST as rotateRunnerKey } from '@/app/api/user/runner-key/route';
import { GET as getConsent, PUT as putConsent } from '@/app/api/user/consent/route';
import { GET as exportData } from '@/app/api/user/export/route';
import { DELETE as deleteAccount } from '@/app/api/user/account/route';
import { GET as getSessionMeta } from '@/app/api/user/session-meta/route';
import { POST as runnerSync } from '@/app/api/runner/sync/route';
import { POST as runner2FA } from '@/app/api/runner/2fa/route';
import { GET as pollRunner2FA } from '@/app/api/runner/2fa/[id]/route';
import { POST as presignUpload } from '@/app/api/runner/uploads/presign/route';
import { GET as getTgLink } from '@/app/api/telegram/link/route';
import { POST as telegramWebhook } from '@/app/api/telegram/webhook/route';
import { POST as adminSync } from '@/app/api/admin/sync/route';
import { GET as getSyncLogs } from '@/app/api/cron/sync-logs/route';
import { POST as postChat } from '@/app/api/chat/route';

describe('Comprehensive Security, IDOR, Rate-Limit, Crypto & DPDP/GDPR Suite', () => {
  const runId = crypto.randomUUID().slice(0, 8);
  const originalEnv = { ...process.env };

  const emailA = `test_sec_a_${runId}@example.com`;
  const emailB = `test_sec_b_${runId}@example.com`;
  const adminEmail = `test_sec_admin_${runId}@example.com`;
  const emailLifecycle = `test_sec_life_${runId}@example.com`;
  const testRateIp = `198.51.100.${Math.floor(Math.random() * 200) + 1}`;

  let userAId = '';
  let userBId = '';
  let adminUserId = '';
  let lifecycleUserId = '';
  let keyA = '';
  let companyBId = '';
  let appBId = '';
  let challengeAId = '';

  beforeAll(async () => {
    process.env.ADMIN_EMAILS = adminEmail;
    process.env.TELEGRAM_WEBHOOK_SECRET = `sec_webhook_${runId}`;
    process.env.R2_BUCKET_NAME = process.env.R2_BUCKET_NAME || 'test-proof-bucket';

    const credsA = generateRunnerApiKey();
    keyA = credsA.plaintextKey;

    const uA = await prisma.user.create({
      data: {
        email: emailA,
        name: 'Security User A',
        runnerApiKeyHash: credsA.keyHash,
        fingerprintHash: computeFingerprint('1112223333', 'linkedin.com/in/sec-a'),
        tosAcceptedAt: new Date(),
        automationConsentGivenAt: new Date(),
        llmConsentGivenAt: new Date()
      }
    });
    const uB = await prisma.user.create({
      data: {
        email: emailB,
        name: 'Security User B',
        fingerprintHash: computeFingerprint('4445556666', 'linkedin.com/in/sec-b')
      }
    });
    const uAdmin = await prisma.user.create({
      data: {
        email: adminEmail,
        name: 'Security Admin'
      }
    });
    const uLife = await prisma.user.create({
      data: {
        email: emailLifecycle,
        name: 'Lifecycle Candidate',
        fingerprintHash: computeFingerprint('7778889999', 'linkedin.com/in/sec-life')
      }
    });

    userAId = uA.id;
    userBId = uB.id;
    adminUserId = uAdmin.id;
    lifecycleUserId = uLife.id;

    const compB = await prisma.targetCompany.create({
      data: {
        userId: userBId,
        companyName: 'SecretCorpB',
        careerUrl: `https://boards.greenhouse.io/secretcorpb_${runId}`,
        atsType: 'greenhouse',
        enabled: true
      }
    });
    companyBId = compB.id;

    const appB = await prisma.applicationRecord.create({
      data: {
        userId: userBId,
        jobId: `sec_job_${runId}`,
        company: 'SecretCorpB',
        title: 'Staff Engineer',
        url: `https://boards.greenhouse.io/secretcorpb/jobs/${runId}`,
        status: 'SUBMITTED',
        source: 'AUTO',
        preSubmitScreenshot: `proofs/${userBId}/${runId}/preSubmit.png`,
        finalScreenshot: `proofs/${userBId}/${runId}/final.png`
      }
    });
    appBId = appB.id;

    const chA = await prisma.twoFactorChallenge.create({
      data: {
        userId: userAId,
        tabId: `tab_${runId}`,
        company: 'Stripe',
        jobTitle: 'Backend Engineer',
        status: 'ANSWERED',
        code: '87654321',
        expiresAt: new Date(Date.now() + 10 * 60 * 1000)
      }
    });
    challengeAId = chA.id;
  });

  afterAll(async () => {
    process.env = { ...originalEnv };
    await prisma.rateLimitBucket.deleteMany({
      where: {
        key: { in: [`chat:ip:${testRateIp}`, `tg-link:user:${userAId}`, `runner-key:user:${lifecycleUserId}`] }
      }
    });
    await prisma.twoFactorChallenge.deleteMany({
      where: { userId: { in: [userAId, userBId, adminUserId, lifecycleUserId].filter(Boolean) } }
    });
    await prisma.applicationRecord.deleteMany({
      where: { userId: { in: [userAId, userBId, adminUserId, lifecycleUserId].filter(Boolean) } }
    });
    await prisma.targetCompany.deleteMany({
      where: { userId: { in: [userAId, userBId, adminUserId, lifecycleUserId].filter(Boolean) } }
    });
    await prisma.user.deleteMany({
      where: { id: { in: [userAId, userBId, adminUserId, lifecycleUserId].filter(Boolean) } }
    });
    await prisma.$disconnect();
  });

  it('rejects ALL protected routes with 401 when unauthenticated', async () => {
    mockAuth.mockResolvedValue(null);

    const calls = [
      getProfile(),
      postProfile(new NextRequest('http://localhost/api/user/profile', { method: 'POST', body: '{}' })),
      putPreferences(new NextRequest('http://localhost/api/user/preferences', { method: 'PUT', body: '{}' })),
      getCompanies(),
      postCompany(new NextRequest('http://localhost/api/user/companies', { method: 'POST', body: '{}' })),
      deleteCompany(new NextRequest(`http://localhost/api/user/companies?id=${companyBId}`, { method: 'DELETE' })),
      getApps(),
      postApp(new NextRequest('http://localhost/api/user/applications', { method: 'POST', body: '{}' })),
      getAppProofs(new NextRequest(`http://localhost/api/user/applications/${appBId}/proofs`), {
        params: Promise.resolve({ id: appBId })
      }),
      getViews(),
      postView(new NextRequest('http://localhost/api/user/views', { method: 'POST', body: '{}' })),
      rotateRunnerKey(),
      getConsent(),
      putConsent(new NextRequest('http://localhost/api/user/consent', { method: 'PUT', body: '{}' })),
      exportData(),
      deleteAccount(new NextRequest('http://localhost/api/user/account', { method: 'DELETE', body: '{}' })),
      getSessionMeta(),
      runnerSync(new NextRequest('http://localhost/api/runner/sync', { method: 'POST', body: '{}' })),
      runner2FA(new NextRequest('http://localhost/api/runner/2fa', { method: 'POST', body: '{}' })),
      pollRunner2FA(new NextRequest(`http://localhost/api/runner/2fa/${challengeAId}`), {
        params: Promise.resolve({ id: challengeAId })
      }),
      presignUpload(new NextRequest('http://localhost/api/runner/uploads/presign', { method: 'POST', body: '{}' })),
      getTgLink(),
      adminSync(new NextRequest('http://localhost/api/admin/sync', { method: 'POST' })),
      getSyncLogs(new Request('http://localhost/api/cron/sync-logs'))
    ];

    const responses = await Promise.all(calls);
    for (const res of responses) {
      expect(res.status).toBe(401);
    }
  });

  it('reuses a live Telegram pairing link, so reloading never hits the limit', async () => {
    mockAuth.mockResolvedValue({ user: { id: userAId, email: emailA } });
    const tokens = new Set<string>();
    for (let i = 0; i < 12; i++) {
      const res = await getTgLink();
      expect(res.status).toBe(200);
      tokens.add((await res.json()).token);
    }
    expect(tokens.size).toBe(1);
  });

  it('prevents cross-user IDOR across profile, companies, applications, and proofs even with forged userId/email params', async () => {
    mockAuth.mockResolvedValue({ user: { id: userAId, email: emailA } });

    // Forged userId / email parameters in body must NEVER overwrite or read User B
    const profileRes = await getProfile();
    expect(profileRes.status).toBe(200);
    const profData = await profileRes.json();
    expect(profData.user.id).toBe(userAId);
    expect(profData.user.email).toBe(emailA);

    await postProfile(
      new NextRequest('http://localhost/api/user/profile', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ userId: userBId, email: emailB, name: 'Hijack Attempt' })
      })
    );
    const checkUserB = await prisma.user.findUnique({ where: { id: userBId } });
    expect(checkUserB?.name).toBe('Security User B');

    await putPreferences(
      new NextRequest('http://localhost/api/user/preferences', {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ userId: userBId, targetRoles: ['HackedRole'] })
      })
    );
    const prefsB = await prisma.userPreference.findUnique({ where: { userId: userBId } });
    expect(prefsB).toBeNull();

    // User A cannot delete User B's target company
    const delBRes = await deleteCompany(
      new NextRequest(`http://localhost/api/user/companies?id=${companyBId}`, { method: 'DELETE' })
    );
    expect(delBRes.status).toBe(404);
    expect(await prisma.targetCompany.findUnique({ where: { id: companyBId } })).not.toBeNull();

    // User A cannot read User B's application proof URLs (returns 404 anti-enumeration)
    const proofRes = await getAppProofs(
      new NextRequest(`http://localhost/api/user/applications/${appBId}/proofs`),
      { params: Promise.resolve({ id: appBId }) }
    );
    expect(proofRes.status).toBe(404);

    // Runner sync rejects raw userEmail / userId even with valid Bearer key
    const forgedSyncRes = await runnerSync(
      new NextRequest('http://localhost/api/runner/sync', {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${keyA}`,
          'Content-Type': 'application/json'
        },
        body: JSON.stringify({ userEmail: emailB })
      })
    );
    expect(forgedSyncRes.status).toBe(400);
  });

  it('enforces 403 on admin endpoints for non-admin sessions and grants access for ADMIN_EMAILS', async () => {
    // Non-admin user -> 403
    mockAuth.mockResolvedValue({ user: { id: userAId, email: emailA } });
    expect((await getSyncLogs(new Request('http://localhost/api/cron/sync-logs'))).status).toBe(403);
    expect((await adminSync(new NextRequest('http://localhost/api/admin/sync', { method: 'POST' }))).status).toBe(403);

    const userMeta = await (await getSessionMeta()).json();
    expect(userMeta.isAdmin).toBe(false);
    const nonAdminProfile = await (await getProfile()).json();
    expect(nonAdminProfile.isAdmin).toBe(false);

    // Admin user -> 200
    mockAuth.mockResolvedValue({ user: { id: adminUserId, email: adminEmail } });
    const adminMeta = await (await getSessionMeta()).json();
    expect(adminMeta.isAdmin).toBe(true);
    const adminProfile = await (await getProfile()).json();
    expect(adminProfile.isAdmin).toBe(true);
    expect((await getSyncLogs(new Request('http://localhost/api/cron/sync-logs'))).status).toBe(200);
  });

  it('enforces Postgres serverless rate limit on guest /api/chat requests (5 allowed, 6th returns 429 + Retry-After)', async () => {
    mockAuth.mockResolvedValue(null);

    for (let i = 1; i <= 5; i++) {
      const req = new NextRequest('http://localhost/api/chat', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'x-forwarded-for': testRateIp
        },
        body: JSON.stringify({
          messages: [{ role: 'user', content: `Quick question #${i}` }],
          jobContext: { company_name: 'Stripe', job_title: 'Engineer' }
        })
      });
      const res = await postChat(req);
      expect(res.status).toBe(200);
    }

    const req6 = new NextRequest('http://localhost/api/chat', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'x-forwarded-for': testRateIp
      },
      body: JSON.stringify({
        messages: [{ role: 'user', content: 'Rate limited 6th message' }],
        jobContext: { company_name: 'Stripe', job_title: 'Engineer' }
      })
    });
    const res6 = await postChat(req6);
    expect(res6.status).toBe(429);
    expect(Number(res6.headers.get('retry-after'))).toBeGreaterThanOrEqual(1);
    expect(res6.headers.get('x-ratelimit-limit')).toBe('5');
    expect(res6.headers.get('x-ratelimit-remaining')).toBe('0');
  });

  it('uses constant-time secret verification and rejects wrong, empty, or mismatched-length secrets safely', async () => {
    expect(timingSafeSecretEqual('abc', 'abc')).toBe(true);
    expect(timingSafeSecretEqual('short', 'muchlongerstring')).toBe(false);
    expect(timingSafeSecretEqual('', '')).toBe(false);
    expect(timingSafeSecretEqual(null, 'secret')).toBe(false);

    for (const badSecret of ['', 'short', 'wrong_length_much_longer_than_expected_secret_value']) {
      const req = new NextRequest('http://localhost/api/telegram/webhook', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          ...(badSecret ? { 'x-telegram-bot-api-secret-token': badSecret } : {})
        },
        body: JSON.stringify({ message: { chat: { id: '123' }, text: 'hi' } })
      });
      const res = await telegramWebhook(req);
      expect(res.status).toBe(401);
    }

    // Fail closed when secret env var is unset
    const saved = process.env.TELEGRAM_WEBHOOK_SECRET;
    delete process.env.TELEGRAM_WEBHOOK_SECRET;
    const failClosedRes = await telegramWebhook(
      new NextRequest('http://localhost/api/telegram/webhook', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({})
      })
    );
    expect(failClosedRes.status).toBe(500);
    process.env.TELEGRAM_WEBHOOK_SECRET = saved;
  });

  it('computes peppered HMAC-SHA256 fingerprints uniformly and zeroizes consumed 2FA codes', async () => {
    process.env.FINGERPRINT_PEPPER = 'pepper-one-secret';
    const fp1 = computeFingerprint('+91 98765-43210', 'https://www.linkedin.com/in/Test-User/?trk=foo');
    const fp2 = computeFingerprint('919876543210', 'linkedin.com/in/test-user');
    expect(fp1).toBeTruthy();
    expect(fp1).toBe(fp2);

    process.env.FINGERPRINT_PEPPER = 'pepper-two-rotated';
    const fpRotated = computeFingerprint('919876543210', 'linkedin.com/in/test-user');
    expect(fpRotated).not.toBe(fp1);

    // Poll 2FA challenge -> delivers code once AND zeroizes DB code column to null
    const pollRes = await pollRunner2FA(
      new NextRequest(`http://localhost/api/runner/2fa/${challengeAId}`, {
        method: 'GET',
        headers: { Authorization: `Bearer ${keyA}` }
      }),
      { params: Promise.resolve({ id: challengeAId }) }
    );
    expect(pollRes.status).toBe(200);
    expect(await pollRes.json()).toEqual({ status: 'ANSWERED', code: '87654321' });

    const dbChallenge = await prisma.twoFactorChallenge.findUnique({ where: { id: challengeAId } });
    expect(dbChallenge?.status).toBe('CONSUMED');
    expect(dbChallenge?.code).toBeNull();
  });

  it('enforces DPDP/GDPR consent gating, safe JSON data export, and full R2 + DB account erasure', async () => {
    mockAuth.mockResolvedValue({ user: { id: lifecycleUserId, email: emailLifecycle } });

    // 1. Before consent: POST /api/user/runner-key -> 403
    const unconsentedKeyRes = await rotateRunnerKey();
    expect(unconsentedKeyRes.status).toBe(403);

    // 2. Accept ToS + automationConsent -> runner key succeeds
    const grantRes = await putConsent(
      new NextRequest('http://localhost/api/user/consent', {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ acceptTos: true, llmConsent: true, automationConsent: true })
      })
    );
    expect(grantRes.status).toBe(200);

    // Runner keys are for admins only.
    const adminEmails = process.env.ADMIN_EMAILS;
    process.env.ADMIN_EMAILS = '';
    expect((await rotateRunnerKey()).status).toBe(403);
    process.env.ADMIN_EMAILS = emailLifecycle;
    const keyRes = await rotateRunnerKey();
    if (adminEmails === undefined) delete process.env.ADMIN_EMAILS;
    else process.env.ADMIN_EMAILS = adminEmails;
    expect(keyRes.status).toBe(200);
    const { key: lifecycleKey } = await keyRes.json();
    expect(lifecycleKey.startsWith('gc_run_')).toBe(true);

    // 3. Withdraw automationConsent -> immediately nulls runnerApiKeyHash (401 on sync)
    const revokeRes = await putConsent(
      new NextRequest('http://localhost/api/user/consent', {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ automationConsent: false })
      })
    );
    expect(revokeRes.status).toBe(200);
    expect((await revokeRes.json()).hasRunnerToken).toBe(false);

    const revokedSync = await runnerSync(
      new NextRequest('http://localhost/api/runner/sync', {
        method: 'POST',
        headers: { Authorization: `Bearer ${lifecycleKey}` }
      })
    );
    expect(revokedSync.status).toBe(401);

    // 4. Data Export strips internal hashes
    const expRes = await exportData();
    expect(expRes.status).toBe(200);
    expect(expRes.headers.get('content-disposition')).toContain('my-career-data.json');
    const expJson = await expRes.json();
    expect(expJson.profile.email).toBe(emailLifecycle);
    expect(expJson.profile.runnerApiKeyHash).toBeUndefined();
    expect(expJson.profile.fingerprintHash).toBeUndefined();

    // 5. Account erasure requires exact confirmation and cleans mocked R2 + cascades DB
    const badDel = await deleteAccount(
      new NextRequest('http://localhost/api/user/account', {
        method: 'DELETE',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ confirm: 'WRONG' })
      })
    );
    expect(badDel.status).toBe(400);

    // Verify R2 prefix deletion helper against mock S3 client
    const sentCommands: object[] = [];
    const mockS3 = {
      send: async (cmd: object) => {
        sentCommands.push(cmd);
        if (cmd.constructor.name === 'ListObjectsV2Command') {
          return {
            IsTruncated: false,
            Contents: [{ Key: `proofs/${lifecycleUserId}/b1/final.png` }]
          };
        }
        return {};
      }
    };
    const r2Cleanup = await deleteAllUserProofs(lifecycleUserId, mockS3 as unknown as Pick<S3Client, 'send'>);
    expect(r2Cleanup.deletedCount).toBe(1);
    expect(sentCommands.length).toBe(2);

    const okDel = await deleteAccount(
      new NextRequest('http://localhost/api/user/account', {
        method: 'DELETE',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ confirm: 'DELETE_MY_ACCOUNT' })
      })
    );
    expect(okDel.status).toBe(200);
    const delBody = await okDel.json();
    expect(delBody.deleted).toBe(true);
    expect(await prisma.user.findUnique({ where: { id: lifecycleUserId } })).toBeNull();
  });
});
