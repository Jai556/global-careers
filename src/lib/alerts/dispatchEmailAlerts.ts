import type { Prisma } from '@prisma/client';
import { formatDisclosedCompensation } from '@/lib/compensation';
import { formatDisplayLocation } from '@/lib/jobDisplay';
import { JOB_LIST_SELECT, jobSearchWhere, withoutRepeats, type JobSearchParams } from '@/lib/jobSearch';
import { isCountryCode } from '@/lib/openTo';
import { openToWhere } from '@/lib/openToServer';
import { prisma } from '@/lib/prisma';
import { acquireDbLease } from '@/lib/rateLimit';
import { SITE_URL } from '@/lib/siteUrl';
import { emailAlertSender, unsubscribeUrls } from './emailSettings';

/** Resend's free plan stops at 100 emails a day and 3,000 a month. The rest stays free for contact messages. */
export const MAX_EMAILS_PER_DAY = 90;
const JOBS_PER_EMAIL = 10;
const DAY_MS = 86_400_000;
const SEND_WINDOW_MS = 150_000;

type AlertJob = Prisma.JobGetPayload<{ select: typeof JOB_LIST_SELECT }>;

const escapeHtml = (text: string) =>
  text.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;').replace(/'/g, '&#39;');

export function buildAlertEmail(jobs: AlertJob[], searches: string[], unsubscribePage: string) {
  const rows = jobs.map(job => {
    const pay = formatDisclosedCompensation(job, 'ORIGINAL');
    return {
      title: job.job_title,
      line: `${job.company_name} · ${formatDisplayLocation(job)}`,
      pay: pay.formattedSalary ? `${pay.formattedSalary}${pay.periodLabel ? ` / ${pay.periodLabel}` : ''}` : 'Pay not disclosed',
      url: `${SITE_URL}/jobs/${encodeURIComponent(job.job_id)}`
    };
  });
  const why = `You turned on email alerts for: ${searches.join(', ')}.`;
  const subject = (jobs.length === 1 ? `New job: ${jobs[0].job_title} at ${jobs[0].company_name}` : `${jobs.length} new jobs for your saved search`).replace(/\s+/g, ' ').slice(0, 150);
  return {
    subject,
    text: [
      ...rows.map(row => `${row.title}\n${row.line}\n${row.pay}\n${row.url}`),
      `${why}\nStop these emails: ${unsubscribePage}`
    ].join('\n\n'),
    html: `<div style="max-width:560px;margin:0 auto;padding:16px;font-family:Arial,sans-serif;color:#0b1430;line-height:1.5">
<p style="font-size:18px;font-weight:bold;margin:0 0 16px">GlobalCareers</p>
${rows.map(row => `<div style="padding:14px 0;border-top:1px solid #d5ddf0">
<a href="${escapeHtml(row.url)}" style="font-size:17px;font-weight:bold;color:#12378f">${escapeHtml(row.title)}</a>
<div>${escapeHtml(row.line)}</div><div style="color:#4a5878">${escapeHtml(row.pay)}</div></div>`).join('\n')}
<p style="padding-top:16px;border-top:1px solid #d5ddf0;font-size:13px;color:#4a5878">${escapeHtml(why)}<br>
<a href="${escapeHtml(unsubscribePage)}" style="color:#12378f">Unsubscribe</a> · <a href="${SITE_URL}/dashboard?tab=applied" style="color:#12378f">Change your alerts</a></p></div>`
  };
}

/** One email a day at most for each person, with the new jobs from every saved search they switched on. */
export async function dispatchEmailAlerts({ fetchImpl = fetch, now = new Date() }: { fetchImpl?: typeof fetch; now?: Date } = {}) {
  const summary = { configured: false, people: 0, emailsSent: 0, failed: 0, waitingForTomorrow: 0 };
  const sender = emailAlertSender();
  if (!sender) return summary;
  summary.configured = true;
  const lease = await acquireDbLease('lock:email-job-alerts', 5 * 60_000);
  if (!lease.acquired) return summary;

  try {
    const [searches, recent] = await Promise.all([
      prisma.savedSearch.findMany({
        where: { alertsEnabled: true, user: { emailVerified: { not: null } } },
        include: { user: { select: { id: true, email: true } } }
      }),
      prisma.jobAlertDelivery.groupBy({ by: ['userId'], where: { channel: 'email', status: 'SENT' }, _max: { sentAt: true } })
    ]);
    const lastSent = new Map(recent.map(row => [row.userId, row._max.sentAt?.getTime() ?? 0]));
    const dayStart = new Date(now).setUTCHours(0, 0, 0, 0);
    let left = MAX_EMAILS_PER_DAY - [...lastSent.values()].filter(time => time >= dayStart).length;

    const people = new Map<string, typeof searches>();
    for (const search of searches) people.set(search.userId, [...(people.get(search.userId) ?? []), search]);
    // Whoever has waited longest goes first, so the daily limit never leaves the same people out.
    const queue = [...people].filter(([id]) => (lastSent.get(id) ?? 0) < dayStart).sort(([a], [b]) => (lastSent.get(a) ?? 0) - (lastSent.get(b) ?? 0));
    const deadline = Date.now() + SEND_WINDOW_MS;

    for (const [userId, mine] of queue) {
      if (left <= 0 || Date.now() > deadline) {
        summary.waitingForTomorrow++;
        continue;
      }
      summary.people++;
      const found: AlertJob[] = [];
      const names: string[] = [];
      for (const search of mine) {
        const params = (search.queryParams ?? {}) as JobSearchParams;
        const open = typeof params.open === 'string' ? params.open : '';
        // Starts a day before the alert was switched on, so the first email is not a flood of old jobs.
        const since = new Date(Math.max(now.getTime() - 3 * DAY_MS, search.updatedAt.getTime() - DAY_MS));
        const jobs = await prisma.job.findMany({
          where: { AND: [jobSearchWhere(params), { posted_date: { gte: since } }, ...(isCountryCode(open) ? [await openToWhere(open)] : [])] },
          orderBy: [{ posted_date: 'desc' }, { job_id: 'asc' }],
          take: 60,
          select: JOB_LIST_SELECT
        });
        if (jobs.length) names.push(search.name);
        found.push(...jobs);
      }
      const seen = new Set(
        (await prisma.jobAlertDelivery.findMany({ where: { userId, channel: 'email', jobId: { in: found.map(job => job.job_id) } }, select: { jobId: true } })).map(row => row.jobId)
      );
      const jobs = withoutRepeats(found.filter(job => !seen.has(job.job_id)).sort((a, b) => b.posted_date.getTime() - a.posted_date.getTime())).slice(0, JOBS_PER_EMAIL);
      if (!jobs.length) continue;

      const links = unsubscribeUrls(userId);
      const email = buildAlertEmail(jobs, names, links.page);
      const ok = await fetchImpl('https://api.resend.com/emails', {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${sender.key}`,
          'Content-Type': 'application/json',
          // A retry on the same day can never send the email twice.
          'Idempotency-Key': `job-alert-${userId}-${now.toISOString().slice(0, 10)}`
        },
        body: JSON.stringify({
          from: sender.from,
          to: [mine[0].user.email],
          ...email,
          headers: { 'List-Unsubscribe': `<${links.oneClick}>`, 'List-Unsubscribe-Post': 'List-Unsubscribe=One-Click' }
        }),
        signal: AbortSignal.timeout(10_000)
      }).then(response => response.ok, () => false);
      if (!ok) {
        summary.failed++;
        continue;
      }
      await prisma.jobAlertDelivery.createMany({
        data: jobs.map(job => ({ userId, jobId: job.job_id, channel: 'email', status: 'SENT', attempts: 1, sentAt: now })),
        skipDuplicates: true
      });
      summary.emailsSent++;
      left--;
    }
    return summary;
  } finally {
    await lease.release();
  }
}
