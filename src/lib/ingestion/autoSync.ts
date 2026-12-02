import { after } from 'next/server';
import { prisma } from '../prisma';
import { runJobIngestion } from './syncJobs';

export const AUTO_SYNC_INTERVAL_MS = 6 * 60 * 60 * 1000; // Every 6 hours
const CHECK_COOLDOWN_MS = 5 * 60 * 1000; // Re-check DB at most every 5 minutes per warm instance

const globalAutoSync = globalThis as unknown as {
  __autoSyncLastCheckedMs?: number;
  __autoSyncLastScheduledMs?: number;
};

/**
 * Checks whether any enabled JobSource needs a fresh ingestion run based on the fixed 6-hour interval.
 */
export async function isAutoSyncDue(
  nowMs = Date.now(),
  intervalMs = AUTO_SYNC_INTERVAL_MS
): Promise<boolean> {
  const aggregate = await prisma.jobSource.aggregate({
    where: { enabled: true },
    _max: { lastSyncedAt: true }
  });

  const lastSynced = aggregate?._max?.lastSyncedAt;
  if (!lastSynced) return true;
  return nowMs - new Date(lastSynced).getTime() >= intervalMs;
}

/**
 * Non-blocking fixed-interval sync scheduler using Next.js `after()`.
 * Concurrency across instances is coordinated by Postgres advisory lock inside `runJobIngestion()`.
 */
export async function scheduleAutoSyncIfDue(
  scheduleFn: (task: () => Promise<void>) => void = (task) => after(task)
): Promise<boolean> {
  if (
    process.env.NODE_ENV === 'test' ||
    process.env.NEXT_PHASE === 'phase-production-build'
  ) {
    return false;
  }

  const nowMs = Date.now();
  const lastChecked = globalAutoSync.__autoSyncLastCheckedMs || 0;
  if (nowMs - lastChecked < CHECK_COOLDOWN_MS) {
    return false;
  }
  globalAutoSync.__autoSyncLastCheckedMs = nowMs;

  try {
    const due = await isAutoSyncDue(nowMs);
    if (!due) return false;

    const lastScheduled = globalAutoSync.__autoSyncLastScheduledMs || 0;
    if (nowMs - lastScheduled < CHECK_COOLDOWN_MS) {
      return false;
    }
    globalAutoSync.__autoSyncLastScheduledMs = nowMs;

    scheduleFn(async () => {
      try {
        await runJobIngestion();
      } catch (err) {
        console.error('[AutoSync] Background scheduled ingestion failed:', err);
      }
    });
    return true;
  } catch (err) {
    console.error('[AutoSync] Failed checking lastSyncedAt:', err);
    return false;
  }
}
