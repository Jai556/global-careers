import crypto from 'crypto';
import { prisma } from '@/lib/prisma';
import { STARTUP_BOARDS_SEED } from '@/data/startupBoardsSeed';
import { fetchAtsBoardJobs, type ScannedJobItem } from '@/lib/companyScanner';
import { inferMappedLocation, inferRemoteStatus } from '@/lib/sources/locationMapper';
import { stripHtml } from '@/lib/ingestion/enrichJob';
import { upsertJob } from '@/lib/ingestion/upsertJob';
import { getExchangeRatesToInr } from '@/lib/ingestion/forex';
import { dispatchTelegramAlertsForJobs, type DispatchAlertsSummary } from '@/lib/alerts/dispatchTelegramAlerts';
import { acquireDbLease, type DbLeaseHandle } from '@/lib/rateLimit';

export const BOARD_POLLER_ADVISORY_LOCK_ID = 84729104;
const CURATED_BOARDS = new Set(STARTUP_BOARDS_SEED.map(board => board.boardUrl));
const GENERAL_SOURCE_NAMES = { greenhouse: 'Greenhouse', lever: 'Lever', ashby: 'Ashby' } as const;

export interface PollBoardsOptions {
  batchSize?: number;
  concurrency?: number;
  boardIds?: string[];
  fetchImpl?: typeof fetch;
  now?: Date;
  sendAlerts?: boolean;
  dispatchAlerts?: boolean;
  acquireAdvisoryLock?: () => Promise<boolean>;
  releaseAdvisoryLock?: () => Promise<void>;
}

export interface PollBoardsSummary {
  status: 'skipped_already_running' | 'completed';
  boardsPolled: number;
  boardsSkippedUnchanged: number;
  boardsFailed: number;
  jobsExpired?: number;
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
    .map(i => JSON.stringify([i.id, i.url, i.title, i.location, i.description, i.workplaceType, i.employmentType, i.isRemote, i.publishedAt, i.compensation]))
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
      update: { lastAttemptAt: now },
      create: {
        name: 'StartupMonitor',
        baseUrl: 'https://boards-api.greenhouse.io',
        enabled: true,
        lastAttemptAt: now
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

    const ratesSnapshot = boards.length ? await getExchangeRatesToInr() : undefined;
    let boardsSkippedUnchanged = 0;
    let boardsFailed = 0;
    let jobsUpserted = 0;
    let newlyCreatedJobs = 0;
    let jobsExpired = 0;
    let boardsPolled = 0;
    const pollDeadline = Date.now() + 205_000;

    for (let i = 0; i < boards.length; i += concurrency) {
      if (Date.now() >= pollDeadline) break;
      const batch = boards.slice(i, i + concurrency);
      boardsPolled += batch.length;
      await Promise.all(batch.map(async board => {
        try {
          const items = await fetchAtsBoardJobs(board.boardUrl, board.atsType, fetchImpl, {
            includeContent: board.atsType === 'greenhouse',
            requireComplete: true
          });
          const contentHash = computeBoardJobsHash(items);
          const candidates = Array.from(new Map(items.map(item => {
            const ids = buildDeterministicBoardJobId(board.boardToken, board.atsType, item);
            return [ids.sourceJobId, { item, ids }];
          })).values());

          const result = await prisma.$transaction(async tx => {
            const unchanged = board.lastContentHash === contentHash;
            let created = 0;
            if (unchanged) {
              await tx.job.updateMany({
                where: { watchedBoardId: board.id, is_expired: false },
                data: { last_checked: now, lastSeenAt: now }
              });
            } else {
              const existing = await tx.job.findMany({
                where: { OR: [
                  { watchedBoardId: board.id },
                  { application_url: { in: candidates.map(({ item }) => item.url) }, is_expired: false }
                ] },
                select: { job_id: true, application_url: true }
              });
              const existingIds = new Set(existing.map(job => job.job_id));
              const existingUrls = new Set(existing.map(job => job.application_url));

              for (const { item, ids } of candidates) {
                const { country, countryCode, city } = inferMappedLocation(
                  item.location,
                  board.countryHint,
                  item.description || ''
                );
                const remoteStatus = inferRemoteStatus(item.location, item.workplaceType, item.isRemote);
                const newListing = !existingIds.has(ids.dbJobId) && !existingUrls.has(item.url);
                const publishedAt = item.publishedAt ? new Date(item.publishedAt) : now;
                await upsertJob({
                  sourceId: monitorSource.id,
                  sourceName: 'StartupMonitor',
                  sourceJobId: ids.sourceJobId,
                  jobTitle: item.title || 'Open Role',
                  companyName: board.companyName,
                  companyLogoUrl: null,
                  companyWebsite: board.website,
                  country, countryCode, city,
                  location: item.location || 'Global',
                  locationOriginal: item.location || null,
                  remoteStatus,
                  salaryDisclosed: false,
                  salaryPeriod: 'not_disclosed',
                  ...item.compensation,
                  experienceRequired: 'Experience Required',
                  educationRequired: 'Degree Preferred',
                  skills: [],
                  jobType: /\bintern(?:ship)?\b/i.test(item.employmentType || '') ? 'internship' : 'full-time',
                  jobDescription: stripHtml(item.description || '').slice(0, 6000),
                  sourceUrl: item.url,
                  applicationUrl: item.url,
                  postedDate: Number.isNaN(publishedAt.getTime()) ? now : publishedAt,
                  lastChecked: now,
                  lastSeenAt: now,
                  language: 'en',
                  visaSponsorship: false,
                  isStartup: board.isStartup,
                  isExpired: false
                }, ratesSnapshot, { db: tx, watchedBoardId: board.id, alertPending: options.sendAlerts !== false && newListing });
                if (newListing) created++;
                existingUrls.add(item.url);
              }
            }

            let expired = unchanged ? 0 : (await tx.job.updateMany({
              where: { watchedBoardId: board.id, is_expired: false,
                ...(candidates.length ? { sourceJobId: { notIn: candidates.map(({ ids }) => ids.sourceJobId) } } : {})
              },
              data: { is_expired: true, alertPending: false }
            })).count;

            // The general ATS adapters also ingest a subset of these curated boards.
            // Reconcile their copies against the same complete snapshot.
            const generalSource = GENERAL_SOURCE_NAMES[board.atsType as keyof typeof GENERAL_SOURCE_NAMES];
            if (generalSource && CURATED_BOARDS.has(board.boardUrl)) {
              const present = candidates.flatMap(({ item }) => [item.id, `${board.boardToken}_${item.title}`])
                .filter((id): id is string => Boolean(id));
              const result = await tx.job.updateMany({
                where: {
                  source_name: generalSource,
                  company_name: board.companyName,
                  is_expired: false,
                  last_checked: { lte: now },
                  ...(candidates.length ? { NOT: { OR: [
                    { sourceJobId: { in: present } },
                    { application_url: { in: candidates.map(({ item }) => item.url) } }
                  ] } } : {})
                },
                data: { is_expired: true }
              });
              expired += result.count;
            }

            await tx.watchedBoard.update({
              where: { id: board.id },
              data: { lastPolledAt: now, lastSuccessfulPollAt: now, lastContentHash: contentHash, consecutiveFailures: 0 }
            });
            return { unchanged, created, expired };
          }, { timeout: 45_000 });

          if (result.unchanged) boardsSkippedUnchanged++;
          else jobsUpserted += candidates.length;
          newlyCreatedJobs += result.created;
          jobsExpired += result.expired;
        } catch (error) {
          boardsFailed++;
          console.warn('[BoardPoll] Failed to refresh board', board.id, error instanceof Error ? error.message : error);
          await prisma.watchedBoard.update({
            where: { id: board.id },
            data: {
              lastPolledAt: now,
              consecutiveFailures: { increment: 1 }
            }
          });
        }
      }));
    }

    if (boardsPolled > 0 && boardsPolled === boards.length && boardsFailed === 0) {
      await prisma.jobSource.update({ where: { id: monitorSource.id }, data: { lastSyncedAt: now } });
    }

    const alertSummary: Pick<DispatchAlertsSummary, 'alertsSent' | 'skippedDuplicate'> =
      options.sendAlerts === false || options.dispatchAlerts === false
        ? { alertsSent: 0, skippedDuplicate: 0 }
        : await dispatchTelegramAlertsForJobs([], { fetchImpl, now, includeDiscovered: true });

    return {
      status: 'completed',
      boardsPolled,
      boardsSkippedUnchanged,
      boardsFailed,
      jobsUpserted,
      newlyCreatedJobs,
      jobsExpired,
      alertsSent: alertSummary.alertsSent,
      skippedDuplicateAlerts: alertSummary.skippedDuplicate
    };
  } finally {
    await releaseLock();
  }
}
