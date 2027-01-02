import { beforeEach, describe, expect, it, vi } from 'vitest';

const db = vi.hoisted(() => ({
  searches: [] as Array<Record<string, unknown>>,
  jobs: [] as Array<Record<string, unknown>>,
  deliveries: [] as Array<{ userId: string; jobId: string; channel: string; status: string; sentAt: Date }>,
  unsubscribed: [] as string[]
}));

vi.mock('@/lib/rateLimit', () => ({ acquireDbLease: async () => ({ acquired: true, release: async () => {} }) }));
vi.mock('@/lib/prisma', () => ({
  prisma: {
    savedSearch: {
      findMany: async () => db.searches,
      updateMany: async ({ where }: { where: { userId: string } }) => {
        db.unsubscribed.push(where.userId);
        return { count: 1 };
      }
    },
    job: { findMany: async () => db.jobs },
    jobAlertDelivery: {
      groupBy: async () => {
        const last = new Map<string, Date>();
        for (const row of db.deliveries) last.set(row.userId, row.sentAt);
        return [...last].map(([userId, sentAt]) => ({ userId, _max: { sentAt } }));
      },
      findMany: async ({ where }: { where: { userId: string } }) => db.deliveries.filter(row => row.userId === where.userId),
      createMany: async ({ data }: { data: typeof db.deliveries }) => {
        db.deliveries.push(...data);
        return { count: data.length };
      }
    }
  }
}));

import { POST as unsubscribe } from '@/app/api/alerts/unsubscribe/route';
import { GET as emailCron } from '@/app/api/cron/email-alerts/route';
import { buildAlertEmail, dispatchEmailAlerts, MAX_EMAILS_PER_DAY } from '@/lib/alerts/dispatchEmailAlerts';
import { emailAlertSender, unsubscribeUrls } from '@/lib/alerts/emailSettings';
import { isInAppBrowser, safeReturnPath } from '@/lib/auth/startSignIn';

const now = new Date('2027-01-02T07:00:00Z');
const job = (id: string, extra = {}) => ({
  job_id: id, job_title: `Engineer ${id}`, company_name: 'Acme', location: 'Pune, India', locationTextOriginal: null, city: 'Pune', country: 'India', country_code: 'IN',
  remote_status: 'on-site', salary_disclosed: false, salary_min: null, salary_max: null, salary_currency: 'INR', salary_period: 'annual', salary_inr_min: null, salary_inr_max: null,
  posted_date: now, ...extra
});
const search = (userId: string, name = 'React') => ({ id: `s-${userId}-${name}`, userId, name, queryParams: { skill: 'React' }, updatedAt: now, user: { id: userId, email: `${userId}@example.test` } });
const mailer = (ok = true) => vi.fn(async (...args: Parameters<typeof fetch>) => (void args, new Response('{}', { status: ok ? 200 : 500 })));
const body = (send: ReturnType<typeof mailer>, call = 0) => JSON.parse(String(send.mock.calls[call][1]?.body));

beforeEach(() => {
  db.searches = [search('ana')];
  db.jobs = [job('1'), job('2')];
  db.deliveries = [];
  db.unsubscribed = [];
  vi.stubEnv('AUTH_SECRET', 'test-secret');
  vi.stubEnv('CRON_SECRET', 'cron-test');
  vi.stubEnv('RESEND_API_KEY', 'test-key');
  vi.stubEnv('RESEND_FROM_EMAIL', 'Global Careers <alerts@example.test>');
});

describe('sign-in page', () => {
  it('only returns people to this site', () => {
    expect(safeReturnPath('/jobs?skill=React')).toBe('/jobs?skill=React');
    for (const bad of ['https://evil.example', '//evil.example', '/\\evil.example', 'javascript:alert(1)', '/signin?callbackUrl=/signin', '', undefined]) {
      expect(safeReturnPath(bad)).toBe('/dashboard');
    }
  });

  it('spots apps where Google blocks sign-in', () => {
    expect(isInAppBrowser('Mozilla/5.0 (iPhone; CPU iPhone OS 19_0) AppleWebKit/605.1.15 Mobile/15E148 Instagram 400.0.0')).toBe(true);
    expect(isInAppBrowser('Mozilla/5.0 (Linux; Android 16) AppleWebKit/537.36 Chrome/150 Mobile Safari/537.36')).toBe(false);
  });
});

describe('email alerts', () => {
  it('stay off until there is a key and a sender on a real domain', async () => {
    vi.stubEnv('RESEND_FROM_EMAIL', 'Global Careers <onboarding@resend.dev>');
    expect(emailAlertSender()).toBeNull();
    const send = mailer();
    expect(await dispatchEmailAlerts({ fetchImpl: send, now })).toMatchObject({ configured: false, emailsSent: 0 });
    expect(send).not.toHaveBeenCalled();
  });

  it('send one email a day with no repeated job', async () => {
    db.searches = [search('ana', 'React'), search('ana', 'Node')];
    const send = mailer();
    await dispatchEmailAlerts({ fetchImpl: send, now });
    await dispatchEmailAlerts({ fetchImpl: send, now });
    expect(send).toHaveBeenCalledTimes(1);
    expect(body(send).to).toEqual(['ana@example.test']);
    expect(db.deliveries.map(row => row.jobId)).toEqual(['1', '2']);

    db.jobs = [job('2'), job('3')];
    await dispatchEmailAlerts({ fetchImpl: send, now: new Date('2027-01-03T07:00:00Z') });
    expect(body(send, 1).text).toContain('Engineer 3');
    expect(body(send, 1).text).not.toContain('Engineer 2');
  });

  it('send nothing when there are no new jobs, and try again after a failure', async () => {
    db.jobs = [];
    const send = mailer();
    await dispatchEmailAlerts({ fetchImpl: send, now });
    expect(send).not.toHaveBeenCalled();

    db.jobs = [job('1')];
    expect(await dispatchEmailAlerts({ fetchImpl: mailer(false), now })).toMatchObject({ failed: 1, emailsSent: 0 });
    expect(db.deliveries).toEqual([]);
  });

  it('stop at the daily limit and serve whoever waited longest first', async () => {
    db.searches = Array.from({ length: MAX_EMAILS_PER_DAY + 2 }, (_, i) => search(`u${i}`));
    db.deliveries = [{ userId: 'u0', jobId: 'old', channel: 'email', status: 'SENT', sentAt: new Date('2027-01-01T07:00:00Z') }];
    const send = mailer();
    expect(await dispatchEmailAlerts({ fetchImpl: send, now })).toMatchObject({ emailsSent: MAX_EMAILS_PER_DAY, waitingForTomorrow: 2 });
    expect(send.mock.calls.map((_, i) => body(send, i).to[0])).not.toContain('u0@example.test');
  });

  it('carry a one-click unsubscribe and escape listing text', async () => {
    const send = mailer();
    await dispatchEmailAlerts({ fetchImpl: send, now });
    const { oneClick } = unsubscribeUrls('ana');
    expect(body(send).headers).toEqual({ 'List-Unsubscribe': `<${oneClick}>`, 'List-Unsubscribe-Post': 'List-Unsubscribe=One-Click' });
    const { html } = buildAlertEmail([job('1', { job_title: '<script>x</script>' })] as never, ['"A" & B'], 'https://x.test');
    expect(html).not.toContain('<script>');
  });

  it('unsubscribe works without sign-in, and only with our own link', async () => {
    const { oneClick } = unsubscribeUrls('ana');
    expect((await unsubscribe(new Request(oneClick, { method: 'POST' }))).status).toBe(200);
    expect(db.unsubscribed).toEqual(['ana']);
    const other = new URL(oneClick);
    other.searchParams.set('u', 'ben');
    expect((await unsubscribe(new Request(other, { method: 'POST' }))).status).toBe(400);
    expect(db.unsubscribed).toEqual(['ana']);
  });

  it('the daily job needs the secret', async () => {
    expect((await emailCron(new Request('http://localhost/api/cron/email-alerts'))).status).toBe(401);
  });
});
