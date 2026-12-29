import { beforeEach, expect, it, vi } from 'vitest';
import { dispatchTelegramAlertsForJobs } from '@/lib/alerts/dispatchTelegramAlerts';

const mock = vi.hoisted(() => ({
  users: vi.fn(), jobs: vi.fn(), claim: vi.fn(), release: vi.fn(),
  enqueue: vi.fn(), pending: vi.fn(), daily: vi.fn(), update: vi.fn()
}));
vi.mock('@/lib/rateLimit', () => ({ acquireDbLease: mock.claim }));
vi.mock('@/lib/prisma', () => ({ prisma: {
  user: { findMany: mock.users },
  job: { findMany: mock.jobs },
  jobAlertDelivery: { createMany: mock.enqueue, findMany: mock.pending, groupBy: mock.daily, update: mock.update }
} }));

const job = {
  job_id: 'fixture-job', job_title: 'Graduate Backend Engineer', company_name: 'Example', country: 'India',
  location: 'India', remote_status: 'remote', experience_required: 'Graduate', visa_sponsorship: false
};
const recipient = {
  id: 'test-user', telegramChatId: 'test-chat',
  preferences: { targetRoles: ['Backend'], preferredCities: [], workModes: ['remote'], experienceLevel: 'graduate', alertsEnabled: true }
};

beforeEach(() => {
  vi.resetAllMocks();
  mock.claim.mockResolvedValue({ acquired: true, release: mock.release });
  mock.users.mockResolvedValue([recipient]);
  mock.jobs.mockResolvedValue([job]);
  mock.enqueue.mockResolvedValue({ count: 1 });
  mock.pending.mockResolvedValue([{ id: 'delivery', userId: recipient.id, jobId: job.job_id, attempts: 0 }]);
  mock.daily.mockResolvedValue([]);
});

it('keeps a failed send pending and records only a confirmed retry as sent', async () => {
  const now = new Date('2026-01-10T11:00:00Z');
  const nextAttempt = new Date('2026-01-10T11:01:00Z');
  const fetchImpl = vi.fn<typeof fetch>()
    .mockResolvedValueOnce(Response.json({ ok: false }, { status: 503 }))
    .mockResolvedValueOnce(Response.json({ ok: true }));
  const first = await dispatchTelegramAlertsForJobs([job], { botToken: 'fixture', now, fetchImpl });
  expect(first.alertsSent).toBe(0);
  expect(mock.update).toHaveBeenLastCalledWith({ where: { id: 'delivery' }, data: {
    status: 'PENDING', attempts: 1, nextAttemptAt: nextAttempt
  } });
  expect(mock.daily.mock.calls[0][0].where.status).toBe('SENT');

  mock.enqueue.mockResolvedValue({ count: 0 });
  mock.pending.mockResolvedValue([{ id: 'delivery', userId: recipient.id, jobId: job.job_id, attempts: 1 }]);
  const second = await dispatchTelegramAlertsForJobs([job], { botToken: 'fixture', now: nextAttempt, fetchImpl });
  expect(second.alertsSent).toBe(1);
  expect(mock.update).toHaveBeenLastCalledWith({ where: { id: 'delivery' }, data: {
    status: 'SENT', attempts: 2, sentAt: nextAttempt
  } });
  expect(mock.release).toHaveBeenCalledTimes(2);
});

it('defers deliveries beyond the confirmed daily cap', async () => {
  const fetchImpl = vi.fn<typeof fetch>();
  mock.daily.mockResolvedValue([{ userId: recipient.id, _count: { _all: 15 } }]);
  const result = await dispatchTelegramAlertsForJobs([job], { botToken: 'fixture', now: new Date('2026-01-10T23:50:00Z'), fetchImpl });
  expect(result.skippedDailyCap).toBe(1);
  expect(fetchImpl).not.toHaveBeenCalled();
  expect(mock.update).toHaveBeenCalledWith({ where: { id: 'delivery' }, data: {
    nextAttemptAt: new Date('2026-01-11T00:00:00Z')
  } });
});

it('does not dispatch alerts unless user explicitly opted in (alertsEnabled === true)', async () => {
  const fetchImpl = vi.fn<typeof fetch>();
  mock.users.mockResolvedValue([
    {
      id: 'no-opt-in',
      telegramChatId: 'chat-2',
      preferences: { targetRoles: ['Backend'], preferredCities: [], workModes: ['remote'], experienceLevel: 'graduate' }
    }
  ]);
  const result = await dispatchTelegramAlertsForJobs([job], { botToken: 'fixture', fetchImpl });
  expect(result.alertsSent).toBe(0);
  expect(mock.enqueue).not.toHaveBeenCalled();
  expect(fetchImpl).not.toHaveBeenCalled();
});
