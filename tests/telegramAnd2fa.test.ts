import crypto from 'crypto';
import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import { NextRequest } from 'next/server';
import { prisma } from '@/lib/prisma';
import { generateRunnerApiKey } from '@/lib/runnerAuth';
import { POST as create2FA } from '@/app/api/runner/2fa/route';
import { GET as poll2FA } from '@/app/api/runner/2fa/[id]/route';
import { POST as telegramWebhook } from '@/app/api/telegram/webhook/route';

describe('FIX 3: Centralized Telegram Webhook & Multi-User 2FA Isolation', () => {
  const testRunId = crypto.randomUUID().slice(0, 8);
  const originalBotToken = process.env.TELEGRAM_BOT_TOKEN;
  const originalWebhookSecret = process.env.TELEGRAM_WEBHOOK_SECRET;

  let userAId = '';
  let userBId = '';
  let keyA = '';
  let keyB = '';
  const chatIdA = `99100${testRunId}`;
  const chatIdB = `99200${testRunId}`;

  beforeAll(async () => {
    process.env.TELEGRAM_WEBHOOK_SECRET = `test_secret_${testRunId}`;
    delete process.env.TELEGRAM_BOT_TOKEN; // avoid outbound Telegram HTTP calls during test

    const credsA = generateRunnerApiKey();
    const credsB = generateRunnerApiKey();
    keyA = credsA.plaintextKey;
    keyB = credsB.plaintextKey;

    const userA = await prisma.user.create({
      data: {
        email: `test_2fa_a_${testRunId}@example.com`,
        name: 'Test User A',
        telegramChatId: chatIdA,
        runnerApiKeyHash: credsA.keyHash
      }
    });
    const userB = await prisma.user.create({
      data: {
        email: `test_2fa_b_${testRunId}@example.com`,
        name: 'Test User B',
        telegramChatId: chatIdB,
        runnerApiKeyHash: credsB.keyHash
      }
    });

    userAId = userA.id;
    userBId = userB.id;
  });

  afterAll(async () => {
    if (originalBotToken !== undefined) process.env.TELEGRAM_BOT_TOKEN = originalBotToken;
    else delete process.env.TELEGRAM_BOT_TOKEN;
    if (originalWebhookSecret !== undefined) process.env.TELEGRAM_WEBHOOK_SECRET = originalWebhookSecret;
    else delete process.env.TELEGRAM_WEBHOOK_SECRET;

    await prisma.twoFactorChallenge.deleteMany({
      where: { userId: { in: [userAId, userBId].filter(Boolean) } }
    });
    await prisma.user.deleteMany({
      where: { id: { in: [userAId, userBId].filter(Boolean) } }
    });
    await prisma.$disconnect();
  });

  it('rejects webhook requests with missing or invalid secret header (401)', async () => {
    const req = new NextRequest('http://localhost/api/telegram/webhook', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'x-telegram-bot-api-secret-token': 'wrong-secret'
      },
      body: JSON.stringify({ message: { chat: { id: chatIdA }, text: '123456' } })
    });

    const res = await telegramWebhook(req);
    expect(res.status).toBe(401);
  });

  it('isolates 2FA challenges across two users and consumes code atomically (no replay)', async () => {
    // 1. User A creates a 2FA challenge
    const createReqA = new NextRequest('http://localhost/api/runner/2fa', {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${keyA}`,
        'Content-Type': 'application/json'
      },
      body: JSON.stringify({
        tabId: `tab_a_${testRunId}`,
        company: 'Stripe',
        jobTitle: 'Backend Engineer'
      })
    });
    const createResA = await create2FA(createReqA);
    expect(createResA.status).toBe(201);
    const { challengeId: challengeA } = await createResA.json();

    // 2. User B creates an independent 2FA challenge simultaneously
    const createReqB = new NextRequest('http://localhost/api/runner/2fa', {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${keyB}`,
        'Content-Type': 'application/json'
      },
      body: JSON.stringify({
        tabId: `tab_b_${testRunId}`,
        company: 'Figma',
        jobTitle: 'Product Engineer'
      })
    });
    const createResB = await create2FA(createReqB);
    expect(createResB.status).toBe(201);
    const { challengeId: challengeB } = await createResB.json();

    // 3. Telegram webhook receives code from User A ONLY
    const webhookReq = new NextRequest('http://localhost/api/telegram/webhook', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'x-telegram-bot-api-secret-token': process.env.TELEGRAM_WEBHOOK_SECRET!
      },
      body: JSON.stringify({
        message: {
          chat: { id: chatIdA },
          text: 'ABCD1234'
        }
      })
    });
    const webhookRes = await telegramWebhook(webhookReq);
    expect(webhookRes.status).toBe(200);
    const webhookData = await webhookRes.json();
    expect(webhookData.challengeId).toBe(challengeA);
    expect(webhookData.status).toBe('ANSWERED');

    // 4. User B's challenge MUST remain PENDING (zero cross-user leakage)
    const dbChallengeB = await prisma.twoFactorChallenge.findUnique({ where: { id: challengeB } });
    expect(dbChallengeB?.status).toBe('PENDING');
    expect(dbChallengeB?.code).toBeNull();

    // 5. User B cannot poll User A's challenge (404)
    const crossPollReq = new NextRequest(`http://localhost/api/runner/2fa/${challengeA}`, {
      method: 'GET',
      headers: { Authorization: `Bearer ${keyB}` }
    });
    const crossPollRes = await poll2FA(crossPollReq, { params: Promise.resolve({ id: challengeA }) });
    expect(crossPollRes.status).toBe(404);

    // 6. User A receives the code ONCE (ANSWERED -> CONSUMED)
    const pollReq1 = new NextRequest(`http://localhost/api/runner/2fa/${challengeA}`, {
      method: 'GET',
      headers: { Authorization: `Bearer ${keyA}` }
    });
    const pollRes1 = await poll2FA(pollReq1, { params: Promise.resolve({ id: challengeA }) });
    expect(pollRes1.status).toBe(200);
    expect(await pollRes1.json()).toEqual({ status: 'ANSWERED', code: 'ABCD1234' });

    // 7. Second poll cannot replay code (status === CONSUMED, code === null)
    const pollReq2 = new NextRequest(`http://localhost/api/runner/2fa/${challengeA}`, {
      method: 'GET',
      headers: { Authorization: `Bearer ${keyA}` }
    });
    const pollRes2 = await poll2FA(pollReq2, { params: Promise.resolve({ id: challengeA }) });
    expect(pollRes2.status).toBe(200);
    expect(await pollRes2.json()).toEqual({ status: 'CONSUMED', code: null });
  });
});
