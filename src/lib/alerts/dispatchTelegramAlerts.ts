import { prisma } from '@/lib/prisma';
import { acquireDbLease } from '@/lib/rateLimit';
import { formatInrPay } from '@/lib/compensation';
import { formatDisplayLocation } from '@/lib/jobDisplay';
import { doesJobMatchUserPreferences, type MatchableJob } from './jobMatcher';

export const MAX_DAILY_TELEGRAM_ALERTS = 15;

export interface DispatchAlertsOptions {
  fetchImpl?: typeof fetch;
  botToken?: string | null;
  appBaseUrl?: string;
  now?: Date;
  includeDiscovered?: boolean;
}

export interface DispatchAlertsSummary {
  candidatesEvaluated: number;
  alertsSent: number;
  skippedDuplicate: number;
  skippedDailyCap: number;
}

export function formatTelegramJobAlertMessage(
  job: MatchableJob,
  matchReason: string,
  appBaseUrl: string
): string {
  const badges: string[] = [];
  if (job.visa_sponsorship) badges.push('Visa Sponsored');
  if (/graduate|fresher|\b0 years/i.test(job.experience_required || '')) badges.push('Graduate/Fresher');
  const pay = job.salary_inr_max ?? job.salary_inr_min;
  if (pay && job.salary_disclosed !== false) badges.push(formatInrPay(pay, job.salary_period));

  const jobDetailUrl = `${appBaseUrl.replace(/\/$/, '')}/jobs/${encodeURIComponent(job.job_id)}`;

  return [
    `New Job Alert: ${job.job_title}`,
    `Company: ${job.company_name}`,
    `Location: ${formatDisplayLocation(job)} (${job.remote_status})`,
    badges.length > 0 ? `Highlights: ${badges.join(' | ')}` : '',
    `Match: ${matchReason}`,
    `View Details: ${jobDetailUrl}`
  ]
    .filter(Boolean)
    .join('\n');
}

const MAX_ATTEMPTS = 6;
const MAX_SENDS_PER_RUN = 60;
const SEND_WINDOW_MS = 50_000;

const ALERT_JOB_SELECT = {
  job_id: true,
  job_title: true,
  company_name: true,
  country: true,
  location: true,
  remote_status: true,
  experience_required: true,
  visa_sponsorship: true,
  salary_period: true,
  salary_disclosed: true,
  job_type: true,
  salary_inr_min: true,
  salary_inr_max: true,
  skills: true
} as const;

/**
 * Durable discovery and delivery are independent of board writes and Telegram availability.
 * The lease serializes delivery so successful sends can be counted against each user's quota.
 */
export async function dispatchTelegramAlertsForJobs(
  jobs: MatchableJob[],
  options: DispatchAlertsOptions = {}
): Promise<DispatchAlertsSummary> {
  const summary = { candidatesEvaluated: 0, alertsSent: 0, skippedDuplicate: 0, skippedDailyCap: 0 };
  const botToken = options.botToken === undefined ? process.env.TELEGRAM_BOT_TOKEN : options.botToken;
  if (!botToken) return summary;
  const lease = await acquireDbLease('lock:telegram-job-alerts', 5 * 60_000);
  if (!lease.acquired) return summary;

  const fetchImpl = options.fetchImpl ?? fetch;
  const now = options.now ?? new Date();
  const appBaseUrl = options.appBaseUrl || process.env.APP_BASE_URL || process.env.NEXTAUTH_URL || process.env.BACKEND_API_URL || 'https://www.globalcareers.page';
  const today = new Date(now);
  today.setUTCHours(0, 0, 0, 0);
  const tomorrow = new Date(today.getTime() + 86_400_000);

  try {
    const discovered = options.includeDiscovered ? await prisma.job.findMany({
      where: { alertPending: true, is_expired: false },
      orderBy: [{ last_checked: 'asc' }, { job_id: 'asc' }],
      take: 60,
      select: ALERT_JOB_SELECT
    }) : [];
    const input = new Map([...discovered, ...jobs].map(job => [job.job_id, job]));
    if (input.size) {
      let cursor: string | undefined;
      do {
        const subscribers = await prisma.user.findMany({
          where: { telegramChatId: { not: null }, preferences: { is: { alertsEnabled: true } } },
          orderBy: { id: 'asc' },
          ...(cursor ? { cursor: { id: cursor }, skip: 1 } : {}),
          take: 200,
          select: { id: true, preferences: true }
        });
        if (!subscribers.length) break;
        summary.candidatesEvaluated += subscribers.length;
        const deliveries = [];
        for (const sub of subscribers) {
          for (const job of input.values()) {
            if (doesJobMatchUserPreferences(job, sub.preferences).matches) {
              deliveries.push({ userId: sub.id, jobId: job.job_id, nextAttemptAt: now });
            }
          }
        }
        for (let index = 0; index < deliveries.length; index += 500) {
          const batch = deliveries.slice(index, index + 500);
          const created = await prisma.jobAlertDelivery.createMany({ data: batch, skipDuplicates: true });
          summary.skippedDuplicate += batch.length - created.count;
        }
        cursor = subscribers.length === 200 ? subscribers.at(-1)?.id : undefined;
      } while (cursor);

      if (discovered.length) {
        await prisma.job.updateMany({
          where: { job_id: { in: discovered.map(job => job.job_id) } },
          data: { alertPending: false }
        });
      }
    }

    const pending = await prisma.jobAlertDelivery.findMany({
      where: { channel: 'telegram', status: 'PENDING', nextAttemptAt: { lte: now },
        ...(options.includeDiscovered ? {} : { jobId: { in: [...input.keys()] } })
      },
      orderBy: [{ nextAttemptAt: 'asc' }, { id: 'asc' }],
      take: MAX_SENDS_PER_RUN
    });
    if (!pending.length) return summary;
    const pendingJobIds = [...new Set(pending.map(row => row.jobId))];
    const userIds = [...new Set(pending.map(row => row.userId))];
    const [candidateJobs, recipients, deliveriesToday] = await Promise.all([
      prisma.job.findMany({
        where: { job_id: { in: pendingJobIds }, is_expired: false },
        select: ALERT_JOB_SELECT
      }),
      prisma.user.findMany({ where: { id: { in: userIds }, telegramChatId: { not: null } },
        select: { id: true, telegramChatId: true, preferences: true } }),
      prisma.jobAlertDelivery.groupBy({
        by: ['userId'], where: { userId: { in: userIds }, channel: 'telegram', status: 'SENT',
          sentAt: { gte: today, lt: tomorrow } }, _count: { _all: true }
      })
    ]);
    const availableJobs = new Map([...candidateJobs, ...jobs].map(job => [job.job_id, job]));
    const recipientsById = new Map(recipients.map(user => [user.id, user]));
    const sentToday = new Map(deliveriesToday.map(row => [row.userId, row._count._all]));
    const deadline = Date.now() + SEND_WINDOW_MS;

    for (const delivery of pending) {
      if (Date.now() >= deadline) break;
      const job = availableJobs.get(delivery.jobId);
      const user = recipientsById.get(delivery.userId);
      const match = job && doesJobMatchUserPreferences(job, user?.preferences);
      const where = { id: delivery.id };
      if (!job || !user?.telegramChatId || !match || !match.matches) {
        await prisma.jobAlertDelivery.update({ where, data: { status: 'CANCELLED' } });
        continue;
      }
      const count = sentToday.get(user.id) ?? 0;
      if (count >= MAX_DAILY_TELEGRAM_ALERTS) {
        summary.skippedDailyCap++;
        await prisma.jobAlertDelivery.update({ where, data: { nextAttemptAt: tomorrow } });
        continue;
      }

      let success = false;
      let terminal = false;
      let retryAfterMs = 0;
      try {
        const response = await fetchImpl(`https://api.telegram.org/bot${botToken}/sendMessage`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            chat_id: user.telegramChatId,
            text: formatTelegramJobAlertMessage(job, match.reason, appBaseUrl),
            disable_web_page_preview: true
          }),
          signal: AbortSignal.timeout(8000)
        });
        const payload: { ok?: boolean; error_code?: number; parameters?: { retry_after?: number } } =
          await response.json().catch(() => ({}));
        success = response.ok && payload.ok === true;
        terminal = [400, 403].includes(payload.error_code ?? response.status);
        retryAfterMs = Math.min(86_400, Math.max(0, payload.parameters?.retry_after ?? 0)) * 1000;
      } catch {
        // Network errors leave the delivery pending.
      }

      const attempts = delivery.attempts + 1;
      if (success) {
        await prisma.jobAlertDelivery.update({ where, data: { status: 'SENT', attempts, sentAt: options.now ?? new Date() } });
        sentToday.set(user.id, count + 1);
        summary.alertsSent++;
      } else {
        const delayMs = Math.max(retryAfterMs, 60_000 * 2 ** (attempts - 1));
        await prisma.jobAlertDelivery.update({
          where, data: { attempts, status: terminal || attempts >= MAX_ATTEMPTS ? 'FAILED' : 'PENDING',
            nextAttemptAt: new Date(now.getTime() + delayMs) }
        });
      }
    }
    return summary;
  } finally {
    await lease.release();
  }
}
