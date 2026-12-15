import crypto from 'crypto';
import { prisma } from '@/lib/prisma';
import { STARTUP_BOARDS_SEED } from '@/data/startupBoardsSeed';
import { fetchAtsBoardJobs, type ScannedJobItem } from '@/lib/companyScanner';
import { inferMappedLocation, inferRemoteStatus } from '@/lib/sources/locationMapper';
import { stripHtml } from '@/lib/ingestion/enrichJob';
import { upsertJob } from '@/lib/ingestion/upsertJob';
import { getExchangeRatesToInr } from '@/lib/ingestion/forex';
import { dispatchTelegramAlertsForJobs } from '@/lib/alerts/dispatchTelegramAlerts';
import { acquireDbLease, type DbLeaseHandle } from '@/lib/rateLimit';

export const BOARD_POLLER_ADVISORY_LOCK_ID = 84729104;
const MAX_CONSECUTIVE_FAILURES = 10;

export interface PollBoardsOptions {
  batchSize?: number;
  concurrency?: number;
  boardIds?: string[];
  fetchImpl?: typeof fetch;
  now?: Date;
  sendAlerts?: boolean;
  acquireAdvisoryLock?: () => Promise<boolean>;
  releaseAdvisoryLock?: () => Promise<void>;
}

export interface PollBoardsSummary {
  status: 'skipped_already_running' | 'completed';
  boardsPolled: number;
  boardsSkippedUnchanged: number;
  boardsFailed: number;
  jobsUpserted: number;
  newlyCreatedJobs: number;
  alertsSent: number;
  skippedDuplicateAlerts: number;
}

/**
 * Ensures the curated startup boards exist in WatchedBoard without overwriting
 * operational polling cursors or user-configured board toggles.
 */
export async function seedWatchedBoardsIfNeeded(): Promise<number> {
  const existingCount = await prisma.watchedBoard.count();
  if (existingCount > 0) return 0;

  const result = await prisma.watchedBoard.createMany({
    data: STARTUP_BOARDS_SEED.map(seed => ({
      companyName: seed.companyName,
      website: seed.website,
      atsType: seed.atsType,
      boardToken: seed.boardToken,
      boardUrl: seed.boardUrl,
      countryHint: seed.countryHint || null,
      tier: seed.tier || 1,
      isStartup: true,
      enabled: true
    })),
    skipDuplicates: true
  });

  return result.count;
}

/**
 * Computes a deterministic content fingerprint across active board jobs
 * so unchanged boards skip unnecessary PostgreSQL writes.
 */
export function computeBoardJobsHash(items: ScannedJobItem[]): string {
  const normalized = items
    .map(i => `${i.id || i.url}|${i.title}|${i.location}`)
    .sort()
    .join('\n');
  return crypto.createHash('sha256').update(normalized).digest('hex');
}

function buildDeterministicBoardJobId(boardToken: string, atsType: string, item: ScannedJobItem): {
  sourceJobId: string;
  dbJobId: string;
} {
  const rawKey = item.id
    ? `${atsType}_${boardToken}_${item.id}`
    : crypto.createHash('sha256').update(`${atsType}|${boardToken}|${item.title}|${item.url}`).digest('hex').slice(0, 24);
  return {
    sourceJobId: rawKey,
    dbJobId: `sta_${rawKey}`
  };
}

/**
 * Polls a bounded batch of enabled WatchedBoard rows ordered oldest-first,
 * upserts changed/new startup jobs, and dispatches deduplicated Telegram alerts.
 */
export async function pollWatchedBoardsBatch(
  options: PollBoardsOptions = {}
): Promise<PollBoardsSummary> {
  const batchSize = Math.min(80, Math.max(1, options.batchSize || 35));
  const concurrency = Math.min(10, Math.max(1, options.concurrency || 6));
  const fetchImpl = options.fetchImpl || fetch;
  const now = options.now || new Date();

  let lease: DbLeaseHandle | null = null;

  const acquireLock =
    options.acquireAdvisoryLock ||
    (async () => {
      lease = await acquireDbLease(`lock:cron:${BOARD_POLLER_ADVISORY_LOCK_ID}`, 10 * 60 * 1000);
      return lease.acquired;
    });

  const releaseLock =
    options.releaseAdvisoryLock ||
    (async () => {
      if (lease) {
        await lease.release();
      }
    });

  const acquired = await acquireLock();
  if (!acquired) {
    return {
      status: 'skipped_already_running',
      boardsPolled: 0,
      boardsSkippedUnchanged: 0,
      boardsFailed: 0,
      jobsUpserted: 0,
      newlyCreatedJobs: 0,
      alertsSent: 0,
      skippedDuplicateAlerts: 0
    };
  }

  try {
    await seedWatchedBoardsIfNeeded();

    const monitorSource = await prisma.jobSource.upsert({
      where: { name: 'StartupMonitor' },
      update: { enabled: true },
      create: {
        name: 'StartupMonitor',
        baseUrl: 'https://boards-api.greenhouse.io',
        enabled: true
      }
    });

    const boards = await prisma.watchedBoard.findMany({
      where: {
        enabled: true,
        ...(options.boardIds && options.boardIds.length > 0 ? { id: { in: options.boardIds } } : {})
      },
      orderBy: [{ lastPolledAt: { sort: 'asc', nulls: 'first' } }, { tier: 'asc' }, { createdAt: 'asc' }],
      take: batchSize
    });

    if (boards.length === 0) {
      return {
        status: 'completed',
        boardsPolled: 0,
        boardsSkippedUnchanged: 0,
        boardsFailed: 0,
        jobsUpserted: 0,
        newlyCreatedJobs: 0,
        alertsSent: 0,
        skippedDuplicateAlerts: 0
      };
    }

    const ratesSnapshot = await getExchangeRatesToInr();
    const createdJobsForAlerts: any[] = [];
    let boardsSkippedUnchanged = 0;
    let boardsFailed = 0;
    let jobsUpserted = 0;

    for (let i = 0; i < boards.length; i += concurrency) {
      const slice = boards.slice(i, i + concurrency);
      await Promise.allSettled(
        slice.map(async (board) => {
          try {
            const items = await fetchAtsBoardJobs(board.boardUrl, board.atsType, fetchImpl, {
              includeContent: board.atsType === 'greenhouse'
            });

            const contentHash = computeBoardJobsHash(items);

            if (board.lastContentHash && board.lastContentHash === contentHash && items.length > 0) {
              boardsSkippedUnchanged++;
              await prisma.watchedBoard.update({
                where: { id: board.id },
                data: { lastPolledAt: now, consecutiveFailures: 0 }
              });
              return;
            }

            if (items.length === 0) {
              // Avoid wiping/triggering false failures on empty boards, still record poll timestamp
              await prisma.watchedBoard.update({
                where: { id: board.id },
                data: { lastPolledAt: now, lastContentHash: contentHash }
              });
              return;
            }

            const boundedItems = items.slice(0, 60);
            const candidateMeta = boundedItems.map(item => ({
              item,
              ids: buildDeterministicBoardJobId(board.boardToken, board.atsType, item)
            }));

            const existingRows = await prisma.job.findMany({
              where: {
                OR: [
                  { job_id: { in: candidateMeta.map(m => m.ids.dbJobId) } },
                  { application_url: { in: boundedItems.map(i => i.url) } }
                ]
              },
              select: { job_id: true, application_url: true }
            });
            const existingSet = new Set(existingRows.map(r => r.job_id));
            const existingUrlSet = new Set(existingRows.map(r => r.application_url));

            for (const { item, ids } of candidateMeta) {
              const { country, countryCode, city } = inferMappedLocation(item.location, board.countryHint);
              const remoteStatus = inferRemoteStatus(item.location, item.workplaceType, item.isRemote);
              const plainDesc = stripHtml(item.description || '').slice(0, 6000);

              const saved = await upsertJob(
                {
                  sourceId: monitorSource.id,
                  sourceName: 'StartupMonitor',
                  sourceJobId: ids.sourceJobId,
                  jobTitle: item.title || 'Open Role',
                  companyName: board.companyName,
                  companyLogoUrl: null,
                  companyWebsite: board.website,
                  country,
                  countryCode,
                  city,
                  location: item.location || 'Global',
                  locationOriginal: item.location || null,
                  remoteStatus,
                  salaryDisclosed: false,
                  salaryTextOriginal: null,
                  salaryMin: null,
                  salaryMax: null,
                  salaryCurrency: null,
                  salaryPeriod: 'not_disclosed',
                  experienceRequired: 'Experience Required',
                  educationRequired: 'Degree Preferred',
                  skills: [],
                  jobType: item.employmentType === 'Intern' ? 'internship' : 'full-time',
                  jobDescription: plainDesc,
                  sourceUrl: item.url,
                  applicationUrl: item.url,
                  postedDate: item.publishedAt ? new Date(item.publishedAt) : now,
                  lastChecked: now,
                  lastSeenAt: now,
                  language: 'en',
                  visaSponsorship: false,
                  isStartup: board.isStartup,
                  isExpired: false
                },
                ratesSnapshot
              );

              jobsUpserted++;
              if (!existingSet.has(ids.dbJobId) && !existingUrlSet.has(item.url)) {
                createdJobsForAlerts.push(saved);
              }
            }

            await prisma.watchedBoard.update({
              where: { id: board.id },
              data: {
                lastPolledAt: now,
                lastContentHash: contentHash,
                consecutiveFailures: 0
              }
            });
          } catch {
            boardsFailed++;
            const nextFailures = (board.consecutiveFailures || 0) + 1;
            await prisma.watchedBoard.update({
              where: { id: board.id },
              data: {
                lastPolledAt: now,
                consecutiveFailures: nextFailures,
                enabled: nextFailures < MAX_CONSECUTIVE_FAILURES
              }
            }).catch(() => {});
          }
        })
      );
    }

    await prisma.jobSource.update({
      where: { id: monitorSource.id },
      data: { lastSyncedAt: now }
    });

    const alertSummary =
      options.sendAlerts === false || createdJobsForAlerts.length === 0
        ? { alertsSent: 0, skippedDuplicate: 0 }
        : await dispatchTelegramAlertsForJobs(createdJobsForAlerts, { fetchImpl, now });

    return {
      status: 'completed',
      boardsPolled: boards.length,
      boardsSkippedUnchanged,
      boardsFailed,
      jobsUpserted,
      newlyCreatedJobs: createdJobsForAlerts.length,
      alertsSent: alertSummary.alertsSent,
      skippedDuplicateAlerts: alertSummary.skippedDuplicate
    };
  } finally {
    await releaseLock();
  }
}
