import { isTestListing } from '@/lib/jobFacts';
import { prisma } from '../prisma';
import { acquireDbLease, type DbLeaseHandle } from '../rateLimit';
import { adapters as defaultAdapters } from '../sources';
import type { JobSourceAdapter, NormalizedJob } from '../sources/types';
import { upsertJob } from './upsertJob';
import { getExchangeRatesToInr, type ForexRatesSnapshot } from './forex';

export const CRON_SYNC_ADVISORY_LOCK_ID = 84729103;
const UPSERT_CHUNK_SIZE = 50;
const TOUCH_CHUNK_SIZE = 500;
const DEFAULT_ADAPTER_TIMEOUT_MS = 45000;
const STALE_WINDOW_MS = 24 * 60 * 60 * 1000;
const ROLLING_STALE_WINDOW_MS = 5 * 24 * 60 * 60 * 1000;
/** Jobs of a company we could not read stay open this long, in case its board is only briefly down. */
const MISSED_BOARD_STALE_WINDOW_MS = 3 * 24 * 60 * 60 * 1000;
/** The server stops a sync at 300s, so stop ourselves first and record why. */
export const SYNC_TIME_BUDGET_MS = 260 * 1000;
const MIN_SOURCE_TIME_MS = 45 * 1000;
const EXPIRED_PRUNE_AGE_MS = 5 * 24 * 60 * 60 * 1000;
const STALE_SYNC_RUN_AGE_MS = 20 * 60 * 1000;
const SYNC_RUN_RETENTION_MS = 14 * 24 * 60 * 60 * 1000;
const RATE_LIMIT_RETENTION_MS = 24 * 60 * 60 * 1000;
const WEEKLY_REFRESH_BUCKET_DAYS = 7;
const REFRESH_FORCE_AGE_MS = 14 * 24 * 60 * 60 * 1000;
const CIRCUIT_BREAKER_MIN_RATIO = 0.3;

function stableSourceJobBucket(sourceJobId: string): number {
  let hash = 0;
  for (let i = 0; i < sourceJobId.length; i++) {
    hash = (hash * 31 + sourceJobId.charCodeAt(i)) >>> 0;
  }
  return hash % WEEKLY_REFRESH_BUCKET_DAYS;
}

export interface AdapterSyncResult {
  name: string;
  status: 'SUCCESS' | 'PARTIAL' | 'FAILED' | 'SKIPPED';
  fetched: number;
  created: number;
  updated: number;
  skipped: number;
  expired: number;
  previousActive: number;
  warnings: string[];
}

export interface JobIngestionSummary {
  status: 'skipped_already_running' | 'completed' | 'partial' | 'failed';
  forexSource?: string;
  forexDate?: string;
  fetched: number;
  created: number;
  updated: number;
  skipped: number;
  expired: number;
  pruned?: number;
  sources: AdapterSyncResult[];
}

export function filterAdaptersBySource(
  sourceParam: string | null | undefined,
  adapterList: JobSourceAdapter[] = defaultAdapters
): { valid: boolean; selected: JobSourceAdapter[]; normalizedSource: string | null } {
  if (!sourceParam || !sourceParam.trim()) {
    return { valid: true, selected: adapterList, normalizedSource: null };
  }

  const normalized = sourceParam.trim().toLowerCase();
  const matched = adapterList.filter(a => a.name.toLowerCase() === normalized);
  return {
    valid: matched.length > 0,
    selected: matched,
    normalizedSource: normalized
  };
}

async function runAdapterWithTimeout(
  adapter: JobSourceAdapter,
  sourceId: string,
  fetchedAt: Date,
  timeoutMs: number
) {
  const controller = new AbortController();
  let timer: ReturnType<typeof setTimeout> | undefined;

  const timeoutPromise = new Promise<never>((_, reject) => {
    timer = setTimeout(() => {
      const err = new Error(`Adapter ${adapter.name} timed out after ${timeoutMs}ms`);
      controller.abort(err);
      reject(err);
    }, timeoutMs);
  });

  try {
    return await Promise.race([
      adapter.fetchAndNormalize({
        fetchedAt,
        sourceId,
        signal: controller.signal
      }),
      timeoutPromise
    ]);
  } finally {
    if (timer) clearTimeout(timer);
  }
}

export interface RunJobIngestionOptions {
  sourceFilter?: string | null;
  adapters?: JobSourceAdapter[];
  adapterTimeoutMs?: number;
  /** Stop starting sources and saving jobs once this much time has passed. */
  timeBudgetMs?: number;
  now?: Date;
  ratesSnapshot?: ForexRatesSnapshot;
  acquireAdvisoryLock?: () => Promise<boolean>;
  releaseAdvisoryLock?: () => Promise<void>;
}

/**
 * Coordinates Postgres advisory locking, live 24h ECB forex preloading,
 * chunked job upserts (chunks of 25), and safe per-adapter circuit-breaker expiration.
 */
export async function runJobIngestion(
  options: RunJobIngestionOptions = {}
): Promise<JobIngestionSummary> {
  const adapterList = options.adapters || defaultAdapters;
  const { valid, selected } = filterAdaptersBySource(options.sourceFilter, adapterList);
  if (!valid) {
    throw new Error(`Unsupported source filter "${options.sourceFilter}".`);
  }

  const deadline = Date.now() + (options.timeBudgetMs ?? Infinity);
  let lease: DbLeaseHandle | null = null;

  const acquireLock =
    options.acquireAdvisoryLock ||
    (async () => {
      lease = await acquireDbLease(`lock:cron:${CRON_SYNC_ADVISORY_LOCK_ID}`, 15 * 60 * 1000);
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
      fetched: 0,
      created: 0,
      updated: 0,
      skipped: 0,
      expired: 0,
      sources: []
    };
  }

  const results: AdapterSyncResult[] = [];
  let totalCreated = 0;
  let totalUpdated = 0;
  let totalSkipped = 0;
  let totalExpired = 0;
  let totalPruned = 0;
  let totalFetched = 0;
  let forexSnapshot: ForexRatesSnapshot;

  try {
    forexSnapshot =
      options.ratesSnapshot ||
      (await getExchangeRatesToInr({ forceRefresh: !options.sourceFilter }));

    const runNow = options.now || new Date();
    const timeoutMs = options.adapterTimeoutMs ?? DEFAULT_ADAPTER_TIMEOUT_MS;

    // Recover orphaned RUNNING rows from prior timed-out serverless invocations.
    await prisma.syncRun.updateMany({
      where: {
        status: 'RUNNING',
        startedAt: { lt: new Date(runNow.getTime() - STALE_SYNC_RUN_AGE_MS) }
      },
      data: {
        status: 'FAILED',
        errorMessage: 'Marked failed after exceeding execution window',
        finishedAt: runNow
      }
    }).catch(() => {});

    for (const adapter of selected) {
      const adapterStats: AdapterSyncResult = {
        name: adapter.name,
        status: 'SUCCESS',
        fetched: 0,
        created: 0,
        updated: 0,
        skipped: 0,
        expired: 0,
        previousActive: 0,
        warnings: []
      };

      const source = await prisma.jobSource.upsert({
        where: { name: adapter.name },
        update: { baseUrl: adapter.baseUrl },
        create: { name: adapter.name, baseUrl: adapter.baseUrl }
      });

      if (!source.enabled) {
        adapterStats.status = 'SKIPPED';
        adapterStats.warnings.push('Source is disabled in DB');
        results.push(adapterStats);
        continue;
      }

      const startedAt = options.now || new Date();
      if (deadline - Date.now() < MIN_SOURCE_TIME_MS) {
        adapterStats.status = 'FAILED';
        adapterStats.warnings.push('Not started: the sync ran out of time before reaching this source');
        await prisma.syncRun.create({
          data: {
            sourceName: adapter.name,
            status: 'FAILED',
            errorMessage: adapterStats.warnings[0],
            startedAt,
            finishedAt: startedAt
          }
        });
        results.push(adapterStats);
        continue;
      }

      await prisma.jobSource.update({ where: { id: source.id }, data: { lastAttemptAt: startedAt } });
      const previousActiveCount = await prisma.job.count({
        where: { sourceId: source.id, is_expired: false }
      });
      adapterStats.previousActive = previousActiveCount;

      const syncRun = await prisma.syncRun.create({
        data: {
          sourceName: adapter.name,
          status: 'RUNNING',
          startedAt
        }
      });

      try {
        const fetchedAt = options.now || new Date();
        const { jobs, warnings, missedCompanies } = await runAdapterWithTimeout(
          adapter,
          source.id,
          fetchedAt,
          timeoutMs
        );

        adapterStats.warnings.push(...warnings);
        if (warnings.length) adapterStats.status = 'PARTIAL';
        const unsavedIds: string[] = [];

        // Deduplicate by sourceJobId within a single feed batch
        const uniqueMap = new Map<string, NormalizedJob>();
        for (const item of jobs) {
          if (item?.sourceJobId && !isTestListing(item.jobTitle)) {
            uniqueMap.set(String(item.sourceJobId), item);
          }
        }
        const uniqueJobs = Array.from(uniqueMap.values());
        adapterStats.fetched = uniqueJobs.length;
        totalFetched += uniqueJobs.length;

        if (uniqueJobs.length > 0) {
          const existingRows = await prisma.job.findMany({
            where: { sourceId: source.id },
            select: {
              sourceJobId: true,
              job_title: true,
              location: true,
              remote_status: true,
              application_url: true,
              salary_min: true,
              salary_max: true,
              is_expired: true,
              last_checked: true
            }
          });
          const existingBySourceId = new Map(
            existingRows
              .filter((r): r is typeof r & { sourceJobId: string } => Boolean(r.sourceJobId))
              .map(r => [r.sourceJobId, r])
          );

          const todayBucket = fetchedAt.getUTCDay() % WEEKLY_REFRESH_BUCKET_DAYS;
          const touchOnlyIds: string[] = [];
          const fullUpsertJobs: NormalizedJob[] = [];

          for (const target of uniqueJobs) {
            const key = String(target.sourceJobId);
            const existing = existingBySourceId.get(key);
            const ageMs = existing ? fetchedAt.getTime() - existing.last_checked.getTime() : Infinity;
            const periodicRefreshDue =
              ageMs >= REFRESH_FORCE_AGE_MS ||
              (ageMs >= STALE_WINDOW_MS && stableSourceJobBucket(key) === todayBucket);

            const unchanged =
              Boolean(existing) &&
              !existing!.is_expired &&
              !periodicRefreshDue &&
              existing!.job_title === target.jobTitle &&
              existing!.location === target.location &&
              existing!.remote_status === target.remoteStatus &&
              existing!.application_url === target.applicationUrl &&
              (existing!.salary_min ?? null) === (target.salaryMin ?? null) &&
              (existing!.salary_max ?? null) === (target.salaryMax ?? null);

            if (unchanged) {
              touchOnlyIds.push(key);
            } else {
              fullUpsertJobs.push(target);
            }
          }

          // New jobs matter most if time runs out.
          fullUpsertJobs.sort((a, b) =>
            Number(existingBySourceId.has(String(a.sourceJobId))) - Number(existingBySourceId.has(String(b.sourceJobId))));

          for (let i = 0; i < touchOnlyIds.length; i += TOUCH_CHUNK_SIZE) {
            const idChunk = touchOnlyIds.slice(i, i + TOUCH_CHUNK_SIZE);
            try {
              const touched = await prisma.job.updateMany({
                where: { sourceId: source.id, sourceJobId: { in: idChunk } },
                data: { last_checked: fetchedAt, lastSeenAt: fetchedAt, is_expired: false }
              });
              adapterStats.updated += touched.count;
              totalUpdated += touched.count;
            } catch (err) {
              adapterStats.skipped += idChunk.length;
              totalSkipped += idChunk.length;
              unsavedIds.push(...idChunk);
              adapterStats.warnings.push(
                `DB touch error for ${adapter.name}: ${err instanceof Error ? err.message : 'Unknown error'}`
              );
            }
          }

          for (let i = 0; i < fullUpsertJobs.length; i += UPSERT_CHUNK_SIZE) {
            if (Date.now() >= deadline) {
              const waiting = fullUpsertJobs.slice(i).map(job => String(job.sourceJobId));
              const left = waiting.length;
              // They are still listed, so keep them open until a later sync can update them.
              unsavedIds.push(...waiting);
              adapterStats.skipped += left;
              totalSkipped += left;
              adapterStats.warnings.push(
                `Ran out of time: ${left} of ${uniqueJobs.length} jobs were not saved and wait for the next sync`
              );
              break;
            }
            const chunk = fullUpsertJobs.slice(i, i + UPSERT_CHUNK_SIZE);
            const settled = await Promise.allSettled(
              chunk.map(job => upsertJob(job, forexSnapshot))
            );

            settled.forEach((outcome, idx) => {
              const target = chunk[idx];
              if (outcome.status === 'fulfilled') {
                if (existingBySourceId.has(String(target.sourceJobId))) {
                  adapterStats.updated++;
                  totalUpdated++;
                } else {
                  adapterStats.created++;
                  totalCreated++;
                }
              } else {
                adapterStats.skipped++;
                totalSkipped++;
                unsavedIds.push(String(target.sourceJobId));
                adapterStats.warnings.push(
                  `DB Error on job ${target.sourceJobId}: ${outcome.reason?.message || 'Unknown error'}`
                );
              }
            });
          }
        }

        // Rolling aggregators only return a recent window; snapshot boards return all open jobs.
        const isRollingFeed = adapter.syncStrategy === 'rolling';
        const minExpectedFloor = Math.floor(previousActiveCount * CIRCUIT_BREAKER_MIN_RATIO);
        const meetsCircuitFloor =
          isRollingFeed ||
          (adapterStats.fetched > 0 &&
            (previousActiveCount === 0 || adapterStats.fetched >= minExpectedFloor));

        if (adapterStats.fetched === 0 && previousActiveCount > 0) {
          adapterStats.status = 'PARTIAL';
          adapterStats.warnings.push(
            `Circuit breaker triggered: fetched 0 jobs while ${previousActiveCount} active jobs exist; expiration skipped.`
          );
        } else if (!meetsCircuitFloor && previousActiveCount > 0) {
          adapterStats.status = 'PARTIAL';
          adapterStats.warnings.push(
            `Circuit breaker triggered: fetched ${adapterStats.fetched} < 30% floor (${minExpectedFloor}) of ${previousActiveCount} active jobs; expiration skipped.`
          );
        } else if (adapterStats.fetched > 0 && (!warnings.length || missedCompanies)) {
          const staleWindow = isRollingFeed ? ROLLING_STALE_WINDOW_MS : STALE_WINDOW_MS;
          const staleDate = new Date(fetchedAt.getTime() - staleWindow);
          const expiredRes = await prisma.job.updateMany({
            where: {
              sourceId: source.id,
              lastSeenAt: { lt: staleDate },
              is_expired: false,
              // Jobs still listed but not saved this time must stay open.
              ...(unsavedIds.length ? { sourceJobId: { notIn: unsavedIds } } : {}),
              ...(missedCompanies?.length
                ? {
                    OR: [
                      { company_name: { notIn: missedCompanies } },
                      { lastSeenAt: { lt: new Date(fetchedAt.getTime() - MISSED_BOARD_STALE_WINDOW_MS) } }
                    ]
                  }
                : {})
            },
            data: { is_expired: true }
          });
          adapterStats.expired = expiredRes.count;
          totalExpired += expiredRes.count;

          // Prune aged expired jobs (>5d) so outdated jobs & empty companies never accumulate
          const pruneCutoff = new Date(fetchedAt.getTime() - EXPIRED_PRUNE_AGE_MS);
          const prunedRes = await prisma.job.deleteMany({
            where: {
              sourceId: source.id,
              is_expired: true,
              OR: [
                { lastSeenAt: { lt: pruneCutoff } },
                { lastSeenAt: null, last_checked: { lt: pruneCutoff } }
              ]
            }
          });
          totalPruned += prunedRes.count;

        }
        if (adapterStats.skipped > 0) adapterStats.status = 'PARTIAL';
        if (adapterStats.status === 'SUCCESS') {
          await prisma.jobSource.update({ where: { id: source.id }, data: { lastSyncedAt: fetchedAt } });
        }
      } catch (err) {
        adapterStats.status = 'FAILED';
        adapterStats.warnings.push(`Critical Adapter Error: ${(err instanceof Error ? err.message : String(err))}`);
      }

      await prisma.syncRun.update({
        where: { id: syncRun.id },
        data: {
          status: adapterStats.status,
          fetchedCount: adapterStats.fetched,
          createdCount: adapterStats.created,
          updatedCount: adapterStats.updated,
          skippedCount: adapterStats.skipped,
          expiredCount: adapterStats.expired,
          errorMessage: adapterStats.warnings.join(' | ') || null,
          finishedAt: new Date()
        }
      });

      results.push(adapterStats);
    }

    const activeResults = results.filter(r => r.status !== 'SKIPPED');
    const allFailed = activeResults.length > 0 && activeResults.every(r => r.status === 'FAILED');
    const anyPartialOrFailed = activeResults.some(
      r => r.status === 'FAILED' || r.status === 'PARTIAL'
    );

    if (!options.sourceFilter && activeResults.some(r => r.status === 'SUCCESS')) {
      const legacyCutoff = new Date(runNow.getTime() - EXPIRED_PRUNE_AGE_MS);
      const legacyPruned = await prisma.job.deleteMany({
        where: {
          sourceId: null,
          OR: [
            { is_expired: true },
            { last_checked: { lt: legacyCutoff } }
          ]
        }
      }).catch(() => ({ count: 0 }));
      totalPruned += legacyPruned.count;

      await Promise.allSettled([
        prisma.syncRun.deleteMany({
          where: { startedAt: { lt: new Date(runNow.getTime() - SYNC_RUN_RETENTION_MS) } }
        }),
        prisma.rateLimitBucket.deleteMany({
          where: { resetAt: { lt: new Date(runNow.getTime() - RATE_LIMIT_RETENTION_MS) } }
        })
      ]);
    }

    return {
      status: allFailed ? 'failed' : anyPartialOrFailed ? 'partial' : 'completed',
      forexSource: forexSnapshot.source,
      forexDate: forexSnapshot.fixingDate,
      fetched: totalFetched,
      created: totalCreated,
      updated: totalUpdated,
      skipped: totalSkipped,
      expired: totalExpired,
      pruned: totalPruned,
      sources: results
    };
  } finally {
    await releaseLock();
  }
}
