import { prisma } from '../prisma';
import { acquireDbLease, type DbLeaseHandle } from '../rateLimit';
import { adapters as defaultAdapters } from '../sources';
import type { JobSourceAdapter, NormalizedJob } from '../sources/types';
import { upsertJob } from './upsertJob';
import { getExchangeRatesToInr, type ForexRatesSnapshot } from './forex';

export const CRON_SYNC_ADVISORY_LOCK_ID = 84729103;
const UPSERT_CHUNK_SIZE = 50;
const DEFAULT_ADAPTER_TIMEOUT_MS = 45000;
const STALE_WINDOW_MS = 24 * 60 * 60 * 1000;
const EXPIRED_PRUNE_AGE_MS = 7 * 24 * 60 * 60 * 1000;
const CIRCUIT_BREAKER_MIN_RATIO = 0.3;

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

      await prisma.jobSource.update({ where: { id: source.id }, data: { lastAttemptAt: runNow } });
      const previousActiveCount = await prisma.job.count({
        where: { sourceId: source.id, is_expired: false }
      });
      adapterStats.previousActive = previousActiveCount;

      const syncRun = await prisma.syncRun.create({
        data: {
          sourceName: adapter.name,
          status: 'RUNNING',
          startedAt: runNow
        }
      });

      try {
        const fetchedAt = options.now || new Date();
        const { jobs, warnings } = await runAdapterWithTimeout(
          adapter,
          source.id,
          fetchedAt,
          timeoutMs
        );

        adapterStats.warnings.push(...warnings);
        if (warnings.length) adapterStats.status = 'PARTIAL';

        // Deduplicate by sourceJobId within a single feed batch
        const uniqueMap = new Map<string, NormalizedJob>();
        for (const item of jobs) {
          if (item?.sourceJobId) {
            uniqueMap.set(String(item.sourceJobId), item);
          }
        }
        const uniqueJobs = Array.from(uniqueMap.values());
        adapterStats.fetched = uniqueJobs.length;
        totalFetched += uniqueJobs.length;

        if (uniqueJobs.length > 0) {
          const existingRows = await prisma.job.findMany({
            where: {
              sourceId: source.id,
              sourceJobId: { in: uniqueJobs.map(j => String(j.sourceJobId)) }
            },
            select: { sourceJobId: true }
          });
          const existingIds = new Set(
            existingRows.map(r => r.sourceJobId).filter((id): id is string => Boolean(id))
          );

          for (let i = 0; i < uniqueJobs.length; i += UPSERT_CHUNK_SIZE) {
            const chunk = uniqueJobs.slice(i, i + UPSERT_CHUNK_SIZE);
            const settled = await Promise.allSettled(
              chunk.map(job => upsertJob(job, forexSnapshot))
            );

            settled.forEach((outcome, idx) => {
              const target = chunk[idx];
              if (outcome.status === 'fulfilled') {
                if (existingIds.has(String(target.sourceJobId))) {
                  adapterStats.updated++;
                  totalUpdated++;
                } else {
                  adapterStats.created++;
                  totalCreated++;
                }
              } else {
                adapterStats.skipped++;
                totalSkipped++;
                adapterStats.warnings.push(
                  `DB Error on job ${target.sourceJobId}: ${outcome.reason?.message || 'Unknown error'}`
                );
              }
            });
          }
        }

        // Per-adapter circuit-breaker expiration
        const minExpectedFloor = Math.floor(previousActiveCount * CIRCUIT_BREAKER_MIN_RATIO);
        const meetsCircuitFloor =
          adapterStats.fetched > 0 &&
          (previousActiveCount === 0 || adapterStats.fetched >= minExpectedFloor);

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
        } else if (adapterStats.fetched > 0 && !warnings.length && adapterStats.skipped === 0) {
          const staleDate = new Date(fetchedAt.getTime() - STALE_WINDOW_MS);
          const expiredRes = await prisma.job.updateMany({
            where: {
              sourceId: source.id,
              lastSeenAt: { lt: staleDate },
              is_expired: false
            },
            data: { is_expired: true }
          });
          adapterStats.expired = expiredRes.count;
          totalExpired += expiredRes.count;

          // Prune aged expired jobs (>7d) so outdated jobs & empty companies never accumulate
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
