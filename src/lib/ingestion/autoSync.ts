import { prisma } from '../prisma';

export const AUTO_SYNC_INTERVAL_MS = 6 * 60 * 60 * 1000;

export async function isAutoSyncDue(nowMs = Date.now(), intervalMs = AUTO_SYNC_INTERVAL_MS): Promise<boolean> {
  const sources = await prisma.jobSource.findMany({
    where: { enabled: true, name: { not: 'StartupMonitor' } },
    select: { lastSyncedAt: true }
  });
  return !sources.length || sources.some(source => !source.lastSyncedAt || nowMs - source.lastSyncedAt.getTime() >= intervalMs);
}
