import { NextResponse } from 'next/server';
import { prisma } from '@/lib/prisma';
import { requireUserSession } from '@/lib/authGuard';
import { getErrorMessage } from '@/lib/errorMessage';

type TelegramUpdate = { message?: { text?: string; chat?: { id?: number } } };

/**
 * POST /api/telegram/poll
 * Lets the authenticated web user verify their Telegram deep link click directly from
 * the dashboard even when the local runner isn't open (when TELEGRAM_BOT_TOKEN is configured).
 */
export async function POST() {
  try {
    const { user: sessionUser, errorResponse } = await requireUserSession();
    if (errorResponse || !sessionUser) return errorResponse!;

    if (sessionUser.telegramChatId) {
      return NextResponse.json({ isLinked: true, chatId: sessionUser.telegramChatId });
    }

    const botToken = process.env.TELEGRAM_BOT_TOKEN;
    if (!botToken) {
      return NextResponse.json({
        isLinked: false,
        needsRunnerOrToken: true,
        message: 'Start runner.js or set TELEGRAM_BOT_TOKEN in .env.local to auto-verify in browser.'
      });
    }

    const activeToken = await prisma.telegramLinkToken.findFirst({
      where: { userId: sessionUser.id, expiresAt: { gt: new Date() } },
      orderBy: { createdAt: 'desc' }
    });

    if (!activeToken) {
      return NextResponse.json({ isLinked: false, message: 'No active link token found. Reload link to generate one.' });
    }

    const res = await fetch(`https://api.telegram.org/bot${botToken}/getUpdates?limit=50`, {
      signal: AbortSignal.timeout(5000)
    });

    if (!res.ok) {
      return NextResponse.json({ isLinked: false, message: 'Telegram bot is currently handled by an active runner or unavailable.' });
    }

    const data = await res.json();
    const updates: TelegramUpdate[] = Array.isArray(data?.result) ? data.result : [];
    const expectedText = `/start ${activeToken.token}`;

    const matched = updates.find(u => {
      const txt = u?.message?.text?.trim();
      return txt === expectedText;
    });

    if (!matched || !matched.message?.chat?.id) {
      return NextResponse.json({
        isLinked: false,
        message: 'Not linked yet. Open the Telegram link and press "Start" in the bot, then click Check again.'
      });
    }

    const chatId = String(matched.message.chat.id);
    const conflict = await prisma.user.findFirst({
      where: { telegramChatId: chatId, id: { not: sessionUser.id } }
    });

    if (conflict) {
      return NextResponse.json({ error: 'This Telegram account is already linked to another user.' }, { status: 409 });
    }

    await prisma.user.update({
      where: { id: sessionUser.id },
      data: { telegramChatId: chatId }
    });
    await prisma.telegramLinkToken.delete({ where: { id: activeToken.id } });

    return NextResponse.json({ isLinked: true, chatId });
  } catch (error) {
    return NextResponse.json({ error: getErrorMessage(error) || 'Internal Server Error' }, { status: 500 });
  }
}
