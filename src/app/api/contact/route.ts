import { NextRequest, NextResponse } from 'next/server';
import { auth } from '@/auth';
import { prisma } from '@/lib/prisma';
import { requireAdminSession } from '@/lib/authGuard';
import { checkRateLimit, createRateLimitHeaders, extractClientIp } from '@/lib/rateLimit';
import { getErrorMessage } from '@/lib/errorMessage';

const DEFAULT_SUPPORT_EMAIL = 'praveen13112004@gmail.com';
const VALID_CATEGORIES = new Set(['bug', 'problem', 'suggestion', 'other']);

function escapeHtml(value: string): string {
  return value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function buildMailtoUrl(to: string, category: string, subject: string, senderName: string, senderEmail: string, message: string): string {
  const fullSubject = `[GlobalCareers ${category.toUpperCase()}] ${subject}`;
  const fullBody = [
    `Category: ${category}`,
    `From: ${senderName} (${senderEmail})`,
    '',
    message
  ].join('\n');
  return `mailto:${to}?subject=${encodeURIComponent(fullSubject)}&body=${encodeURIComponent(fullBody)}`;
}

/**
 * POST /api/contact
 * Stores bug reports, problems, and suggestions in PostgreSQL and forwards
 * notifications to praveen13112004@gmail.com when server mail delivery is configured.
 */
export async function POST(req: NextRequest) {
  try {
    const ip = extractClientIp(req);
    const session = await auth().catch(() => null);
    const sessionUserId = session?.user?.id;

    const rateKey = sessionUserId ? `contact:user:${sessionUserId}` : `contact:ip:${ip}`;
    const rateResult = await checkRateLimit({
      key: rateKey,
      limit: 8,
      windowMs: 30 * 60 * 1000
    });

    if (!rateResult.allowed) {
      return NextResponse.json(
        { error: 'Too many support messages sent recently. Please wait before trying again.' },
        { status: 429, headers: createRateLimitHeaders(rateResult) }
      );
    }

    const body = await req.json().catch(() => ({}));
    const rawName = typeof body?.name === 'string' ? body.name.trim() : '';
    const rawEmail = typeof body?.email === 'string' ? body.email.trim().toLowerCase() : '';
    const rawCategory = typeof body?.category === 'string' ? body.category.trim().toLowerCase() : 'bug';
    const rawSubject = typeof body?.subject === 'string' ? body.subject.trim() : '';
    const rawMessage = typeof body?.message === 'string' ? body.message.trim() : '';
    const rawPageUrl = typeof body?.pageUrl === 'string' ? body.pageUrl.trim().slice(0, 300) : null;

    if (rawName.length < 2 || rawName.length > 100) {
      return NextResponse.json({ error: 'Please enter your name (2-100 characters).' }, { status: 400 });
    }
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(rawEmail)) {
      return NextResponse.json({ error: 'Please provide a valid email address so we can reply.' }, { status: 400 });
    }
    if (rawSubject.length < 3 || rawSubject.length > 160) {
      return NextResponse.json({ error: 'Please enter a brief subject (3-160 characters).' }, { status: 400 });
    }
    if (rawMessage.length < 10 || rawMessage.length > 5000) {
      return NextResponse.json({ error: 'Please describe the problem, bug, or suggestion (at least 10 characters).' }, { status: 400 });
    }

    const category = VALID_CATEGORIES.has(rawCategory) ? rawCategory : 'other';
    const supportEmail = (process.env.SUPPORT_TO_EMAIL || DEFAULT_SUPPORT_EMAIL).trim();

    const record = await prisma.supportMessage.create({
      data: {
        userId: sessionUserId || null,
        senderName: rawName,
        senderEmail: rawEmail,
        category,
        subject: rawSubject,
        message: rawMessage,
        pageUrl: rawPageUrl || null,
        deliveryStatus: 'SAVED'
      }
    });

    let deliveredViaEmail = false;
    const resendKey = process.env.RESEND_API_KEY?.trim();
    const resendFrom = process.env.RESEND_FROM_EMAIL?.trim() || 'Global Careers Support <onboarding@resend.dev>';

    if (resendKey) {
      try {
        const emailRes = await fetch('https://api.resend.com/emails', {
          method: 'POST',
          headers: {
            Authorization: `Bearer ${resendKey}`,
            'Content-Type': 'application/json'
          },
          body: JSON.stringify({
            from: resendFrom,
            to: [supportEmail],
            reply_to: rawEmail,
            subject: `[GlobalCareers ${category.toUpperCase()}] ${rawSubject}`,
            html: [
              `<h3>New ${escapeHtml(category.toUpperCase())} Submission</h3>`,
              `<p><strong>From:</strong> ${escapeHtml(rawName)} (&lt;${escapeHtml(rawEmail)}&gt;)</p>`,
              rawPageUrl ? `<p><strong>Page:</strong> ${escapeHtml(rawPageUrl)}</p>` : '',
              `<p><strong>Ticket ID:</strong> ${escapeHtml(record.id)}</p>`,
              `<hr />`,
              `<p style="white-space:pre-wrap">${escapeHtml(rawMessage)}</p>`
            ].join(''),
            text: [
              `Category: ${category}`,
              `From: ${rawName} <${rawEmail}>`,
              rawPageUrl ? `Page: ${rawPageUrl}` : '',
              `Ticket ID: ${record.id}`,
              '',
              rawMessage
            ]
              .filter(Boolean)
              .join('\n')
          }),
          signal: AbortSignal.timeout(10000)
        });

        if (emailRes.ok) {
          deliveredViaEmail = true;
          await prisma.supportMessage.update({
            where: { id: record.id },
            data: { deliveryStatus: 'EMAILED' }
          });
        }
      } catch (err) {
        console.warn('[Contact Resend Warning]:', getErrorMessage(err) || err);
      }
    }

    // Optional instant Telegram ping to support owner if connected
    const tgToken = process.env.TELEGRAM_BOT_TOKEN?.trim();
    if (tgToken) {
      try {
        const owner = await prisma.user.findUnique({
          where: { email: supportEmail.toLowerCase() },
          select: { telegramChatId: true }
        });
        if (owner?.telegramChatId) {
          await fetch(`https://api.telegram.org/bot${tgToken}/sendMessage`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
              chat_id: owner.telegramChatId,
              text: `Support [${category.toUpperCase()}] from ${rawName} (${rawEmail})\nSubject: ${rawSubject}\n\n${rawMessage.slice(0, 800)}`
            }),
            signal: AbortSignal.timeout(6000)
          }).catch(() => {});
        }
      } catch {
        // Ignore optional Telegram notification error
      }
    }

    const mailtoUrl = buildMailtoUrl(supportEmail, category, rawSubject, rawName, rawEmail, rawMessage);

    return NextResponse.json(
      {
        success: true,
        id: record.id,
        deliveredViaEmail,
        deliveryStatus: deliveredViaEmail ? 'EMAILED' : 'SAVED',
        recipientEmail: supportEmail,
        mailtoUrl,
        message: deliveredViaEmail
          ? `Your ${category} report was sent directly to ${supportEmail} (Ticket ID: ${record.id}).`
          : `Your ${category} report has been saved (Ticket ID: ${record.id}) for ${supportEmail}.`
      },
      { headers: createRateLimitHeaders(rateResult) }
    );
  } catch (error) {
    return NextResponse.json(
      { error: getErrorMessage(error) || 'Could not submit your message right now.' },
      { status: 500 }
    );
  }
}

/**
 * GET /api/contact
 * Admin-only listing of recent support / bug / suggestion messages.
 */
export async function GET() {
  const { errorResponse } = await requireAdminSession();
  if (errorResponse) return errorResponse;

  const messages = await prisma.supportMessage.findMany({
    orderBy: { createdAt: 'desc' },
    take: 50
  });

  return NextResponse.json({ messages });
}
