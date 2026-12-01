import { NextRequest, NextResponse } from 'next/server';
import { prisma } from '@/lib/prisma';
import { authenticateRunnerRequest } from '@/lib/runnerAuth';
import { createPresignedViewUrl } from '@/lib/r2';

const CHALLENGE_TTL_MS = 10 * 60 * 1000; // 10 minutes

/**
 * POST /api/runner/2fa
 * Authenticated via RUNNER_API_KEY. Creates a 10-minute TwoFactorChallenge record
 * and dispatches the alert centrally to the user's linked Telegram chat via server-only bot token.
 */
export async function POST(req: NextRequest) {
  try {
    const runnerUser = await authenticateRunnerRequest(req);
    if (!runnerUser) {
      return NextResponse.json({ error: 'Unauthorized runner key' }, { status: 401 });
    }

    const body = await req.json();
    const { tabId, company, jobTitle, screenshotKey } = body;

    if (!tabId || !company) {
      return NextResponse.json({ error: 'tabId and company are required' }, { status: 400 });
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
        status: 'PENDING',
        screenshotKey: screenshotKey || null,
        expiresAt
      }
    });

    const botToken = process.env.TELEGRAM_BOT_TOKEN;
    let telegramMessageId: string | null = null;

    if (botToken) {
      const signedPhotoUrl = await createPresignedViewUrl(screenshotKey, 300).catch(() => null);
      const alertText =
        `🚨 2FA Security Code Required for ${challenge.company}\n` +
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
      } catch (err: any) {
        console.warn('[Runner 2FA] Telegram notification send warning:', err.message);
      }
    }

    return NextResponse.json(
      {
        challengeId: challenge.id,
        expiresAt: challenge.expiresAt.toISOString(),
        telegramMessageId
      },
      { status: 201 }
    );
  } catch (error: any) {
    return NextResponse.json({ error: error.message }, { status: 500 });
  }
}
