import { NextRequest, NextResponse } from 'next/server';
import { authenticateRunnerRequest } from '@/lib/runnerAuth';
import { createPresignedViewUrl } from '@/lib/r2';
import { getErrorMessage } from '@/lib/errorMessage';

/**
 * POST /api/runner/notify
 * Allows authenticated desktop runners to send status/NEEDS_REVIEW/upgrade alerts
 * via server-side TELEGRAM_BOT_TOKEN without storing bot credentials locally.
 */
export async function POST(req: NextRequest) {
  try {
    const runnerUser = await authenticateRunnerRequest(req);
    if (!runnerUser) {
      return NextResponse.json({ error: 'Unauthorized runner key' }, { status: 401 });
    }

    if (!runnerUser.telegramChatId) {
      return NextResponse.json({ sent: false, reason: 'telegram_not_linked' }, { status: 200 });
    }

    const botToken = process.env.TELEGRAM_BOT_TOKEN;
    if (!botToken) {
      return NextResponse.json({ sent: false, reason: 'bot_token_missing' }, { status: 200 });
    }

    const body = await req.json().catch(() => ({}));
    const title = String(body?.title || 'Runner Notice').slice(0, 120);
    const message = String(body?.message || '').slice(0, 1200);
    const jobUrl = typeof body?.url === 'string' && /^https?:\/\//i.test(body.url) ? body.url : null;
    const screenshotKey = typeof body?.screenshotKey === 'string' ? body.screenshotKey : null;

    if (!message) {
      return NextResponse.json({ error: 'message is required' }, { status: 400 });
    }

    const fullText = jobUrl
      ? `${title}\n\n${message}\n\nFinish manually: ${jobUrl}`
      : `${title}\n\n${message}`;

    const signedPhotoUrl = screenshotKey
      ? await createPresignedViewUrl(screenshotKey, 300, runnerUser.id).catch(() => null)
      : null;

    const endpoint = signedPhotoUrl ? 'sendPhoto' : 'sendMessage';
    const payload = signedPhotoUrl
      ? { chat_id: runnerUser.telegramChatId, photo: signedPhotoUrl, caption: fullText }
      : { chat_id: runnerUser.telegramChatId, text: fullText };

    const tgRes = await fetch(`https://api.telegram.org/bot${botToken}/${endpoint}`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
      signal: AbortSignal.timeout(8000)
    });

    const tgData = await tgRes.json().catch(() => ({}));
    return NextResponse.json({ sent: Boolean(tgData?.ok) }, { status: 200 });
  } catch (error) {
    return NextResponse.json({ error: getErrorMessage(error) || 'Notification error' }, { status: 500 });
  }
}
