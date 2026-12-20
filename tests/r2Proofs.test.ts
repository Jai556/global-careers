import crypto from 'crypto';
import { describe, it, expect, beforeAll, afterAll, vi } from 'vitest';
import { NextRequest } from 'next/server';

const mockAuth = vi.fn();
vi.mock('@/auth', () => ({
  auth: () => mockAuth()
}));

import { prisma } from '@/lib/prisma';
import { generateRunnerApiKey } from '@/lib/runnerAuth';
import { isSafeProofObjectKey } from '@/lib/r2';
import { POST as presignUpload } from '@/app/api/runner/uploads/presign/route';
import { GET as getApplicationProofs } from '@/app/api/user/applications/[id]/proofs/route';

describe('FIX 5: Private Cloudflare R2 Proof Presigning & Ownership Verification', () => {
  const testRunId = crypto.randomUUID().slice(0, 8);
  const originalEnv = { ...process.env };

  let userAId = '';
  let userBId = '';
  const userAEmail = `test_r2_a_${testRunId}@example.com`;
  const userBEmail = `test_r2_b_${testRunId}@example.com`;
  let keyA = '';
  let appRecordAId = '';

  beforeAll(async () => {
    process.env.R2_ACCOUNT_ID = 'test_r2_account_123';
    process.env.R2_ACCESS_KEY_ID = 'test_r2_access_key';
    process.env.R2_SECRET_ACCESS_KEY = 'test_r2_secret_key';
    process.env.R2_BUCKET_NAME = 'global-careers-proofs-test';

    const credsA = generateRunnerApiKey();
    keyA = credsA.plaintextKey;

    const userA = await prisma.user.create({
      data: {
        email: userAEmail,
        name: 'R2 Owner A',
        runnerApiKeyHash: credsA.keyHash
      }
    });
    const userB = await prisma.user.create({
      data: {
        email: userBEmail,
        name: 'Other User B'
      }
    });

    userAId = userA.id;
    userBId = userB.id;

    const record = await prisma.applicationRecord.create({
      data: {
        userId: userAId,
        jobId: `job_${testRunId}`,
        company: 'Stripe',
        title: 'Backend Engineer',
        url: `https://stripe.com/jobs/${testRunId}`,
        status: 'SUBMITTED',
        source: 'AUTO',
        preSubmitScreenshot: `proofs/${userAId}/${testRunId}/preSubmit.png`,
        codeFilledScreenshot: 'C:\\legacy\\local\\code_filled.png',
        finalScreenshot: `proofs/${userAId}/${testRunId}/final.png`
      }
    });
    appRecordAId = record.id;
  });

  afterAll(async () => {
    process.env = { ...originalEnv };
    if (appRecordAId) {
      await prisma.applicationRecord.deleteMany({ where: { id: appRecordAId } });
    }
    await prisma.user.deleteMany({
      where: { id: { in: [userAId, userBId].filter(Boolean) } }
    });
    await prisma.$disconnect();
  });

  it('validates proof key paths safely', () => {
    expect(isSafeProofObjectKey(`proofs/${userAId}/batch1/final.png`)).toBe(true);
    expect(isSafeProofObjectKey('C:\\local\\shot.png')).toBe(false);
    expect(isSafeProofObjectKey('proofs/../secret/final.png')).toBe(false);
    expect(isSafeProofObjectKey(null)).toBe(false);
  });

  it('issues scoped R2 presigned PUT URL only to authenticated runner', async () => {
    const unauthReq = new NextRequest('http://localhost/api/runner/uploads/presign', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ stage: 'preSubmit', contentType: 'image/png' })
    });
    expect((await presignUpload(unauthReq)).status).toBe(401);

    const validReq = new NextRequest('http://localhost/api/runner/uploads/presign', {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${keyA}`,
        'Content-Type': 'application/json'
      },
      body: JSON.stringify({ stage: 'preSubmit', contentType: 'image/png' })
    });
    const validRes = await presignUpload(validReq);
    expect(validRes.status).toBe(200);
    const data = await validRes.json();

    expect(data.objectKey.startsWith(`proofs/${userAId}/`)).toBe(true);
    expect(data.objectKey.endsWith('/preSubmit.png')).toBe(true);
    expect(data.uploadUrl).toContain('r2.cloudflarestorage.com');
    expect(data.uploadUrl).toContain('X-Amz-Signature=');
  });

  it('enforces strict owner-only access on proofs and returns null for legacy local paths', async () => {
    // 1. Unauthenticated -> 401
    mockAuth.mockResolvedValueOnce(null);
    const unauthRes = await getApplicationProofs(
      new NextRequest(`http://localhost/api/user/applications/${appRecordAId}/proofs`),
      { params: Promise.resolve({ id: appRecordAId }) }
    );
    expect(unauthRes.status).toBe(401);

    // 2. Different authenticated user (User B) -> 404 Not Found (anti-enumeration)
    mockAuth.mockResolvedValueOnce({ user: { email: userBEmail } });
    const forbiddenRes = await getApplicationProofs(
      new NextRequest(`http://localhost/api/user/applications/${appRecordAId}/proofs`),
      { params: Promise.resolve({ id: appRecordAId }) }
    );
    expect(forbiddenRes.status).toBe(404);

    // 3. Owning user (User A) -> 200 signed R2 GET URLs, no-store header, null for legacy local path
    mockAuth.mockResolvedValueOnce({ user: { email: userAEmail } });
    const ownerRes = await getApplicationProofs(
      new NextRequest(`http://localhost/api/user/applications/${appRecordAId}/proofs`),
      { params: Promise.resolve({ id: appRecordAId }) }
    );
    expect(ownerRes.status).toBe(200);
    expect(ownerRes.headers.get('cache-control')).toBe('private, no-store, max-age=0');
    const proofs = await ownerRes.json();

    expect(proofs.preSubmitUrl).toContain('r2.cloudflarestorage.com');
    expect(proofs.preSubmitUrl).toContain('X-Amz-Signature=');
    expect(proofs.codeFilledUrl).toBeNull(); // Legacy local Windows path safely filtered
    expect(proofs.finalUrl).toContain('r2.cloudflarestorage.com');
  });
});
