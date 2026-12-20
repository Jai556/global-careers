import { NextRequest, NextResponse } from 'next/server';
import { prisma } from '@/lib/prisma';
import { timingSafeSecretEqual } from '@/lib/security';
import { getErrorMessage } from '@/lib/errorMessage';

/**
 * POST /api/telegram/verify
 * Internal endpoint gated by x-internal-bot-secret (deprecated in favor of /api/telegram/webhook).
 */
export async function POST(req: NextRequest) {
  try {
    const internalSecret = process.env.TELEGRAM_WEBHOOK_SECRET;
    if (!internalSecret) {
      return NextResponse.json({ error: 'TELEGRAM_WEBHOOK_SECRET is not configured' }, { status: 500 });
    }

    const headerSecret = req.headers.get('x-internal-bot-secret');

    if (!timingSafeSecretEqual(headerSecret, internalSecret)) {
      return NextResponse.json({ error: 'Unauthorized internal verification request' }, { status: 401 });
    }

    const body = await req.json();
    const { token, chatId } = body;

    if (!token || !chatId) {
      return NextResponse.json({ error: 'Token and chatId are required' }, { status: 400 });
    }

    const linkToken = await prisma.telegramLinkToken.findUnique({
      where: { token },
      include: { user: true }
    });

    if (!linkToken) {
      return NextResponse.json({ error: 'Invalid or already used token' }, { status: 404 });
    }

    if (linkToken.expiresAt < new Date()) {
      await prisma.telegramLinkToken.delete({ where: { token } });
      return NextResponse.json({ error: 'Token has expired. Please generate a new link in your dashboard.' }, { status: 410 });
    }

    const existingUser = await prisma.user.findFirst({
      where: {
        telegramChatId: String(chatId),
        id: { not: linkToken.userId }
      }
    });

    if (existingUser) {
      return NextResponse.json({
        error: 'This Telegram account is already connected to another user.'
      }, { status: 409 });
    }

    const updatedUser = await prisma.user.update({
      where: { id: linkToken.userId },
      data: {
        telegramChatId: String(chatId)
      }
    });

    await prisma.telegramLinkToken.delete({
      where: { token }
    });

    return NextResponse.json({
      success: true,
      userName: updatedUser.name || 'Applicant',
      email: updatedUser.email
    });
  } catch (error) {
    return NextResponse.json({ error: getErrorMessage(error) || 'Internal Server Error' }, { status: 500 });
  }
}
