import { NextResponse } from 'next/server';
import crypto from 'crypto';
import { prisma } from '@/lib/prisma';
import { requireUserSession } from '@/lib/authGuard';
import { checkRateLimit, createRateLimitHeaders } from '@/lib/rateLimit';
import { getErrorMessage } from '@/lib/errorMessage';

async function resolveBotUsername(): Promise<string> {
  if (process.env.NEXT_PUBLIC_TELEGRAM_BOT_USERNAME) {
    return process.env.NEXT_PUBLIC_TELEGRAM_BOT_USERNAME.replace(/^@/, '').trim();
  }

  const botToken = process.env.TELEGRAM_BOT_TOKEN;
  if (botToken) {
    try {
      const res = await fetch(`https://api.telegram.org/bot${botToken}/getMe`, {
        signal: AbortSignal.timeout(4000)
      });
      if (res.ok) {
        const data = await res.json();
        if (data?.result?.username) return data.result.username;
      }
    } catch {}
  }

  return 'autojobbbot';
}

function pairingResponse(token: string, expiresAt: Date, botUsername: string) {
  return NextResponse.json({
    isLinked: false,
    token,
    botUsername,
    command: `/start ${token}`,
    expiresAt: expiresAt.toISOString(),
    deepLink: `https://t.me/${botUsername}?start=${token}`
  });
}

/**
 * GET /api/telegram/link
 * Generates a short-lived (15 min) private one-time deep link for the authenticated user.
 */
export async function GET() {
  try {
    const { userId, user: sessionUser, errorResponse } = await requireUserSession();
    if (errorResponse || !sessionUser) return errorResponse!;

    const botUsername = await resolveBotUsername();

    if (sessionUser.telegramChatId) {
      return NextResponse.json({
        isLinked: true,
        chatId: sessionUser.telegramChatId,
        botUsername,
        message: 'Telegram is already connected.'
      });
    }

    // Opening the dashboard again reuses a link that still has time left. Only new links are rate limited.
    const current = await prisma.telegramLinkToken.findFirst({
      where: { userId: sessionUser.id, expiresAt: { gt: new Date(Date.now() + 5 * 60 * 1000) } },
      orderBy: { expiresAt: 'desc' }
    });
    if (current) return pairingResponse(current.token, current.expiresAt, botUsername);

    const rate = await checkRateLimit({
      key: `tg-link:user:${userId}`,
      limit: 10,
      windowMs: 60 * 60 * 1000
    });
    if (!rate.allowed) {
      return NextResponse.json(
        { error: 'Rate limit exceeded for Telegram pairing link generation. Try again later.' },
        { status: 429, headers: createRateLimitHeaders(rate) }
      );
    }

    await prisma.telegramLinkToken.deleteMany({
      where: {
        OR: [
          { userId: sessionUser.id },
          { expiresAt: { lt: new Date() } }
        ]
      }
    });

    const token = crypto.randomBytes(16).toString('hex');
    const expiresAt = new Date(Date.now() + 15 * 60 * 1000);

    await prisma.telegramLinkToken.create({
      data: {
        userId: sessionUser.id,
        token,
        expiresAt
      }
    });

    return pairingResponse(token, expiresAt, botUsername);
  } catch (error) {
    return NextResponse.json({ error: getErrorMessage(error) || 'Internal Server Error' }, { status: 500 });
  }
}

/**
 * DELETE /api/telegram/link
 * Unlinks Telegram from the authenticated user's account.
 */
export async function DELETE() {
  try {
    const { user: sessionUser, errorResponse } = await requireUserSession();
    if (errorResponse || !sessionUser) return errorResponse!;

    await prisma.user.update({
      where: { id: sessionUser.id },
      data: { telegramChatId: null }
    });

    return NextResponse.json({ success: true });
  } catch (error) {
    return NextResponse.json({ error: getErrorMessage(error) || 'Internal Server Error' }, { status: 500 });
  }
}
