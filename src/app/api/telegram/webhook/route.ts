import { NextRequest, NextResponse } from 'next/server';
import { prisma } from '@/lib/prisma';
import { timingSafeSecretEqual } from '@/lib/security';
import { getErrorMessage } from '@/lib/errorMessage';

async function sendTelegramMessage(chatId: string | number, text: string) {
  const botToken = process.env.TELEGRAM_BOT_TOKEN;
  if (!botToken) return;

  await fetch(`https://api.telegram.org/bot${botToken}/sendMessage`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      chat_id: chatId,
      text
    }),
    signal: AbortSignal.timeout(8000)
  }).catch(err => console.error('[Telegram Send Error]:', err.message));
}

function extractTwoFactorCode(rawText: string): string | null {
  const trimmed = rawText.trim();
  const compact = trimmed.replace(/[^a-zA-Z0-9]/g, '');
  if (/^[a-zA-Z0-9]{4,8}$/.test(compact) && compact.length === trimmed.replace(/\s+/g, '').length) {
    return compact;
  }
  const match = trimmed.match(/\b([a-zA-Z0-9]{4,8})\b/);
  return match ? match[1] : null;
}

/**
 * POST /api/telegram/webhook
 * Central server-side Telegram Bot API webhook eliminating local runner 409 Conflicts
 * and keeping TELEGRAM_BOT_TOKEN exclusively on the server.
 */
export async function POST(req: NextRequest) {
  try {
    const expectedSecret = process.env.TELEGRAM_WEBHOOK_SECRET;
    if (!expectedSecret) {
      return NextResponse.json({ error: 'TELEGRAM_WEBHOOK_SECRET is not configured' }, { status: 500 });
    }

    const providedSecret = req.headers.get('x-telegram-bot-api-secret-token');

    if (!timingSafeSecretEqual(providedSecret, expectedSecret)) {
      return NextResponse.json({ error: 'Unauthorized webhook caller' }, { status: 401 });
    }

    const update = await req.json();
    const message = update?.message;
    if (!message || !message.chat?.id) {
      return NextResponse.json({ ok: true, ignored: true });
    }

    const chatId = String(message.chat.id);
    const text = (message.text || '').trim();

    if (!text) {
      return NextResponse.json({ ok: true, ignored: true });
    }

    // 1. Handle /start <linkToken> deep-link pairing
    if (text.startsWith('/start')) {
      const token = text.replace(/^\/start\s*/i, '').trim();
      if (!token) {
        await sendTelegramMessage(
          chatId,
          'Welcome! Click "Connect Telegram" inside your Global Careers Dashboard to pair your account.'
        );
        return NextResponse.json({ ok: true, action: 'start_prompt' });
      }

      const linkToken = await prisma.telegramLinkToken.findUnique({
        where: { token },
        include: { user: true }
      });

      if (!linkToken) {
        await sendTelegramMessage(chatId, 'This pairing link is invalid or already used. Please generate a new one in your dashboard.');
        return NextResponse.json({ ok: true, error: 'invalid_token' });
      }

      if (linkToken.expiresAt < new Date()) {
        await prisma.telegramLinkToken.delete({ where: { token } });
        await sendTelegramMessage(chatId, 'This pairing link expired (15m TTL). Please generate a fresh link in your dashboard.');
        return NextResponse.json({ ok: true, error: 'expired_token' });
      }

      const existingConflict = await prisma.user.findFirst({
        where: { telegramChatId: chatId, id: { not: linkToken.userId } }
      });

      if (existingConflict) {
        await sendTelegramMessage(chatId, 'This Telegram account is already connected to another Global Careers user.');
        return NextResponse.json({ ok: true, error: 'conflict' });
      }

      await prisma.user.update({
        where: { id: linkToken.userId },
        data: { telegramChatId: chatId }
      });
      await prisma.telegramLinkToken.delete({ where: { token } });

      await sendTelegramMessage(
        chatId,
        `Connected! Your Telegram is now linked to ${linkToken.user.email}. You will receive 2FA challenges and proofs here.`
      );
      return NextResponse.json({ ok: true, linkedUserId: linkToken.userId });
    }

    // 2. Lookup owning user by telegramChatId
    const user = await prisma.user.findUnique({
      where: { telegramChatId: chatId }
    });

    if (!user) {
      await sendTelegramMessage(chatId, 'Your Telegram is not linked yet. Open your Dashboard to connect your account.');
      return NextResponse.json({ ok: true, unlinked: true });
    }

    const extractReplyForChallenge = (challengeType: string): string | null => {
      if (challengeType === 'QUESTION') {
        const clean = text.trim();
        return clean.length >= 1 && clean.length <= 500 ? clean : null;
      }
      return extractTwoFactorCode(text);
    };

    const now = new Date();
    const replyToMsgId = message.reply_to_message?.message_id
      ? String(message.reply_to_message.message_id)
      : null;

    // 3. Direct reply matching by telegramMessageId
    if (replyToMsgId) {
      const targetChallenge = await prisma.twoFactorChallenge.findFirst({
        where: {
          userId: user.id,
          telegramMessageId: replyToMsgId,
          status: 'PENDING',
          expiresAt: { gt: now }
        }
      });

      if (!targetChallenge) {
        await sendTelegramMessage(chatId, 'That request has already been answered or expired.');
        return NextResponse.json({ ok: true, expiredOrHandled: true });
      }

      const answerValue = extractReplyForChallenge(targetChallenge.challengeType);
      if (!answerValue) {
        const errMsg =
          targetChallenge.challengeType === 'QUESTION'
            ? 'Please reply with a valid text answer (1-500 characters).'
            : 'Please reply with a valid 4-8 character verification code.';
        await sendTelegramMessage(chatId, errMsg);
        return NextResponse.json({ ok: true, ignored: 'invalid_reply_format' });
      }

      await prisma.twoFactorChallenge.update({
        where: { id: targetChallenge.id },
        data: {
          status: 'ANSWERED',
          code: answerValue
        }
      });

      const ackText =
        targetChallenge.challengeType === 'QUESTION'
          ? `Answer "${answerValue}" saved for ${targetChallenge.company} (${targetChallenge.jobTitle}). Filling form and remembering for future apps!`
          : `Code "${answerValue}" received for ${targetChallenge.company} (${targetChallenge.jobTitle}). Submitting now!`;

      await sendTelegramMessage(chatId, ackText);
      return NextResponse.json({ ok: true, challengeId: targetChallenge.id, status: 'ANSWERED', matchedBy: 'reply' });
    }

    // 4. Unreplied ("naked") routing: safe only when 1 PENDING challenge exists
    const activePending = await prisma.twoFactorChallenge.findMany({
      where: {
        userId: user.id,
        status: 'PENDING',
        expiresAt: { gt: now }
      },
      orderBy: { createdAt: 'desc' }
    });

    if (activePending.length === 0) {
      await sendTelegramMessage(chatId, 'No active 2FA challenges or question prompts are waiting right now.');
      return NextResponse.json({ ok: true, pending: 0 });
    }

    if (activePending.length === 1) {
      const target = activePending[0];
      const answerValue = extractReplyForChallenge(target.challengeType);
      if (!answerValue) {
        const errMsg =
          target.challengeType === 'QUESTION'
            ? 'Please reply with a valid text answer (1-500 characters).'
            : 'Please reply with a valid 4-8 character verification code.';
        await sendTelegramMessage(chatId, errMsg);
        return NextResponse.json({ ok: true, ignored: 'invalid_code_format' });
      }

      await prisma.twoFactorChallenge.update({
        where: { id: target.id },
        data: {
          status: 'ANSWERED',
          code: answerValue
        }
      });

      const ackText =
        target.challengeType === 'QUESTION'
          ? `Answer "${answerValue}" saved for ${target.company} (${target.jobTitle}). Resuming and saving to memory!`
          : `Code "${answerValue}" routed to ${target.company} (${target.jobTitle}). Resuming submission!`;

      await sendTelegramMessage(chatId, ackText);
      return NextResponse.json({ ok: true, challengeId: target.id, status: 'ANSWERED', matchedBy: 'single_pending' });
    }

    // Multiple active challenges: ask user to swipe-reply to the specific alert
    const companiesList = activePending
      .slice(0, 5)
      .map(c => `• [${c.challengeType}] ${c.company} (${c.jobTitle})`)
      .join('\n');
    await sendTelegramMessage(
      chatId,
      `You have ${activePending.length} active requests:\n${companiesList}\n\nPlease swipe-reply directly to the specific message.`
    );
    return NextResponse.json({ ok: true, disambiguationRequired: true, pendingCount: activePending.length });
  } catch (error) {
    console.error('[Telegram Webhook Error]:', error);
    return NextResponse.json({ error: getErrorMessage(error) || 'Internal Server Error' }, { status: 500 });
  }
}
