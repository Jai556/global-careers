import { prisma } from '@/lib/prisma';
import { doesJobMatchUserPreferences, type MatchableJob } from './jobMatcher';

export const MAX_DAILY_TELEGRAM_ALERTS = 15;

export interface DispatchAlertsOptions {
  fetchImpl?: typeof fetch;
  botToken?: string | null;
  appBaseUrl?: string;
  now?: Date;
}

export interface DispatchAlertsSummary {
  candidatesEvaluated: number;
  alertsSent: number;
  skippedDuplicate: number;
  skippedDailyCap: number;
}

function formatInrShort(minInr?: number | null, maxInr?: number | null): string | null {
  const val = maxInr || minInr;
  if (!val || val <= 0) return null;
  const lakhs = (val / 100000).toFixed(1).replace(/\.0$/, '');
  return `~₹${lakhs} LPA`;
}

export function formatTelegramJobAlertMessage(
  job: MatchableJob,
  matchReason: string,
  appBaseUrl: string
): string {
  const badges: string[] = [];
  if (job.visa_sponsorship) badges.push('Visa Sponsored');
  if (/graduate|fresher|0 years/i.test(job.experience_required || '')) badges.push('Graduate/Fresher');
  const payText = formatInrShort(job.salary_inr_min, job.salary_inr_max);
  if (payText) badges.push(payText);

  const jobDetailUrl = `${appBaseUrl.replace(/\/$/, '')}/jobs/${encodeURIComponent(job.job_id)}`;

  return [
    `New Job Alert: ${job.job_title}`,
    `Company: ${job.company_name}`,
    `Location: ${job.location} (${job.remote_status})`,
    badges.length > 0 ? `Highlights: ${badges.join(' | ')}` : '',
    `Match: ${matchReason}`,
    `View Details: ${jobDetailUrl}`
  ]
    .filter(Boolean)
    .join('\n');
}

/**
 * Matches newly discovered jobs against subscribed Telegram users and sends
 * deduplicated, daily-capped real-time job alerts.
 */
export async function dispatchTelegramAlertsForJobs(
  jobs: MatchableJob[],
  options: DispatchAlertsOptions = {}
): Promise<DispatchAlertsSummary> {
  if (!jobs || jobs.length === 0) {
    return { candidatesEvaluated: 0, alertsSent: 0, skippedDuplicate: 0, skippedDailyCap: 0 };
  }

  const botToken = options.botToken !== undefined ? options.botToken : process.env.TELEGRAM_BOT_TOKEN;
  if (!botToken) {
    return { candidatesEvaluated: 0, alertsSent: 0, skippedDuplicate: 0, skippedDailyCap: 0 };
  }

  const fetchImpl = options.fetchImpl || fetch;
  const now = options.now || new Date();
  const appBaseUrl = options.appBaseUrl || process.env.NEXTAUTH_URL || process.env.BACKEND_API_URL || 'https://search-smoky-xi.vercel.app';

  const subscribers = await prisma.user.findMany({
    where: {
      telegramChatId: { not: null }
    },
    select: {
      id: true,
      telegramChatId: true,
      preferences: true
    }
  });

  if (subscribers.length === 0) {
    return { candidatesEvaluated: 0, alertsSent: 0, skippedDuplicate: 0, skippedDailyCap: 0 };
  }

  const startOfUtcDay = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate()));
  const jobIds = jobs.map(j => j.job_id);
  const subIds = subscribers.map(s => s.id);

  const [todayDeliveries, existingPairs] = await Promise.all([
    prisma.jobAlertDelivery.groupBy({
      by: ['userId'],
      where: {
        userId: { in: subIds },
        channel: 'telegram',
        sentAt: { gte: startOfUtcDay }
      },
      _count: { id: true }
    }),
    prisma.jobAlertDelivery.findMany({
      where: {
        userId: { in: subIds },
        jobId: { in: jobIds },
        channel: 'telegram'
      },
      select: { userId: true, jobId: true }
    })
  ]);

  const sentCountByUser = new Map<string, number>();
  for (const row of todayDeliveries) {
    sentCountByUser.set(row.userId, row._count.id);
  }

  const deliveredSet = new Set(existingPairs.map(p => `${p.userId}:${p.jobId}`));

  let alertsSent = 0;
  let skippedDuplicate = 0;
  let skippedDailyCap = 0;

  for (const sub of subscribers) {
    if (!sub.telegramChatId || !sub.preferences) continue;
    if (sub.preferences.alertsEnabled === false) continue;

    let todaySent = sentCountByUser.get(sub.id) || 0;

    for (const job of jobs) {
      if (todaySent >= MAX_DAILY_TELEGRAM_ALERTS) {
        skippedDailyCap++;
        break;
      }

      const pairKey = `${sub.id}:${job.job_id}`;
      if (deliveredSet.has(pairKey)) {
        skippedDuplicate++;
        continue;
      }

      const evalResult = doesJobMatchUserPreferences(job, sub.preferences);
      if (!evalResult.matches) continue;

      try {
        await prisma.jobAlertDelivery.create({
          data: {
            userId: sub.id,
            jobId: job.job_id,
            channel: 'telegram'
          }
        });
      } catch {
        skippedDuplicate++;
        continue;
      }

      const text = formatTelegramJobAlertMessage(job, evalResult.reason, appBaseUrl);
      try {
        const res = await fetchImpl(`https://api.telegram.org/bot${botToken}/sendMessage`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            chat_id: sub.telegramChatId,
            text,
            disable_web_page_preview: true
          }),
          signal: AbortSignal.timeout(8000)
        });

        if (res.ok) {
          alertsSent++;
          todaySent++;
          deliveredSet.add(pairKey);
        }
      } catch {
        // Ignore transient Telegram network error without breaking remaining alerts
      }
    }
  }

  return {
    candidatesEvaluated: subscribers.length,
    alertsSent,
    skippedDuplicate,
    skippedDailyCap
  };
}
