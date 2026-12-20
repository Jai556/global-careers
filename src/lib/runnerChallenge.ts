import { NextRequest, NextResponse } from 'next/server';
import { prisma } from '@/lib/prisma';
import { authenticateRunnerRequest } from '@/lib/runnerAuth';
import { createPresignedViewUrl } from '@/lib/r2';
import { getErrorMessage } from '@/lib/errorMessage';

const CHALLENGE_TTL_MS = 10 * 60 * 1000; // 10 minutes

export async function createRunnerChallenge(
  req: NextRequest,
  forcedType?: '2FA' | 'QUESTION'
): Promise<NextResponse> {
  try {
    const runnerUser = await authenticateRunnerRequest(req);
    if (!runnerUser) {
      return NextResponse.json({ error: 'Unauthorized runner key' }, { status: 401 });
    }

    const body = await req.json().catch(() => ({}));
    const {
      tabId,
      company,
      jobTitle,
      screenshotKey,
      promptText,
      questionLabel,
      options,
      challengeType: bodyType
    } = body || {};

    const challengeType: '2FA' | 'QUESTION' =
      forcedType ||
      (String(bodyType || '').toUpperCase() === 'QUESTION' ? 'QUESTION' : '2FA');

    const effectivePrompt =
      typeof (promptText || questionLabel) === 'string'
        ? String(promptText || questionLabel).trim().slice(0, 1000)
        : null;

    if (!tabId || !company) {
      return NextResponse.json({ error: 'tabId and company are required' }, { status: 400 });
    }

    if (challengeType === 'QUESTION' && !effectivePrompt) {
      return NextResponse.json(
        { error: 'promptText (questionLabel) is required for QUESTION challenges' },
        { status: 400 }
      );
    }

    if (!runnerUser.telegramChatId) {
      return NextResponse.json(
        { error: 'Telegram account is not linked. Connect Telegram in your dashboard first.' },
        { status: 400 }
      );
    }

    const expiresAt = new Date(Date.now() + CHALLENGE_TTL_MS);

    const challenge = await prisma.twoFactorChallenge.create({
      data: {
        userId: runnerUser.id,
        tabId: String(tabId),
        company: String(company),
        jobTitle: String(jobTitle || 'Target Role'),
        challengeType,
        promptText: effectivePrompt,
        status: 'PENDING',
        screenshotKey: screenshotKey || null,
        expiresAt
      }
    });

    const botToken = process.env.TELEGRAM_BOT_TOKEN;
    let telegramMessageId: string | null = null;

    if (botToken) {
      const signedPhotoUrl = await createPresignedViewUrl(
        screenshotKey,
        300,
        runnerUser.id
      ).catch(() => null);

      const optionsSnippet =
        Array.isArray(options) && options.length > 0
          ? `\nOptions: ${options.slice(0, 8).join(' | ')}`
          : '';

      const alertText =
        challengeType === 'QUESTION'
          ? `❓ Unknown Question for ${challenge.company}\n` +
            `Role: ${challenge.jobTitle}\n` +
            `Question: "${effectivePrompt}"${optionsSnippet}\n\n` +
            `👉 Swipe-reply with your exact answer (expires in 10 min and saves to your memory).`
          : `🚨 2FA Security Code Required for ${challenge.company}\n` +
            `Role: ${challenge.jobTitle}\n\n` +
            `👉 Swipe-reply to this message with your 4–8 character verification code (expires in 10 min).`;

      const endpoint = signedPhotoUrl ? 'sendPhoto' : 'sendMessage';
      const payload = signedPhotoUrl
        ? {
            chat_id: runnerUser.telegramChatId,
            photo: signedPhotoUrl,
            caption: alertText,
            reply_markup: { force_reply: true, selective: true }
          }
        : {
            chat_id: runnerUser.telegramChatId,
            text: alertText,
            reply_markup: { force_reply: true, selective: true }
          };

      try {
        const tgRes = await fetch(`https://api.telegram.org/bot${botToken}/${endpoint}`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(payload),
          signal: AbortSignal.timeout(8000)
        });
        const tgData = await tgRes.json();
        if (tgData?.ok && tgData?.result?.message_id) {
          telegramMessageId = String(tgData.result.message_id);
          await prisma.twoFactorChallenge.update({
            where: { id: challenge.id },
            data: { telegramMessageId }
          });
        }
      } catch (err) {
        console.warn('[Runner Challenge] Telegram notification send warning:', getErrorMessage(err));
      }
    }

    return NextResponse.json(
      {
        challengeId: challenge.id,
        challengeType: challenge.challengeType,
        expiresAt: challenge.expiresAt.toISOString(),
        telegramMessageId
      },
      { status: 201 }
    );
  } catch (error) {
    return NextResponse.json({ error: getErrorMessage(error) || 'Internal Server Error' }, { status: 500 });
  }
}

export async function pollRunnerChallenge(
  req: NextRequest,
  id: string
): Promise<NextResponse> {
  try {
    const runnerUser = await authenticateRunnerRequest(req);
    if (!runnerUser) {
      return NextResponse.json({ error: 'Unauthorized runner key' }, { status: 401 });
    }

    const challenge = await prisma.twoFactorChallenge.findFirst({
      where: { id, userId: runnerUser.id }
    });

    if (!challenge) {
      return NextResponse.json({ error: 'Challenge not found' }, { status: 404 });
    }

    const isQuestion = challenge.challengeType === 'QUESTION';
    const now = new Date();
    if (challenge.expiresAt < now && (challenge.status === 'PENDING' || challenge.status === 'ANSWERED')) {
      await prisma.twoFactorChallenge.updateMany({
        where: { id: challenge.id, userId: runnerUser.id, status: { in: ['PENDING', 'ANSWERED'] } },
        data: { status: 'EXPIRED', code: null }
      });
      return NextResponse.json(
        isQuestion
          ? { status: 'EXPIRED', code: null, challengeType: 'QUESTION' }
          : { status: 'EXPIRED', code: null }
      );
    }

    if (challenge.status === 'ANSWERED' && challenge.code) {
      const deliveredCode = challenge.code;
      const claimed = await prisma.twoFactorChallenge.updateMany({
        where: {
          id: challenge.id,
          userId: runnerUser.id,
          status: 'ANSWERED'
        },
        data: { status: 'CONSUMED', code: null }
      });

      if (claimed.count === 1) {
        return NextResponse.json(
          isQuestion
            ? {
                status: 'ANSWERED',
                code: deliveredCode,
                answer: deliveredCode,
                challengeType: 'QUESTION',
                promptText: challenge.promptText
              }
            : { status: 'ANSWERED', code: deliveredCode }
        );
      }

      return NextResponse.json(
        isQuestion
          ? { status: 'CONSUMED', code: null, challengeType: 'QUESTION' }
          : { status: 'CONSUMED', code: null }
      );
    }

    return NextResponse.json(
      isQuestion
        ? { status: challenge.status, code: null, challengeType: 'QUESTION' }
        : { status: challenge.status, code: null }
    );
  } catch (error) {
    return NextResponse.json({ error: getErrorMessage(error) || 'Internal Server Error' }, { status: 500 });
  }
}

export async function acknowledgeRunnerChallenge(
  req: NextRequest,
  id: string
): Promise<NextResponse> {
  try {
    const runnerUser = await authenticateRunnerRequest(req);
    if (!runnerUser) {
      return NextResponse.json({ error: 'Unauthorized runner key' }, { status: 401 });
    }

    const updated = await prisma.twoFactorChallenge.updateMany({
      where: { id, userId: runnerUser.id, status: 'ANSWERED' },
      data: { status: 'CONSUMED', code: null }
    });

    return NextResponse.json({ acknowledged: updated.count === 1 });
  } catch (error) {
    return NextResponse.json({ error: getErrorMessage(error) || 'Internal Server Error' }, { status: 500 });
  }
}
