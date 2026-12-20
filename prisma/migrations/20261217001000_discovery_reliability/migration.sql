BEGIN;

-- AlterTable
ALTER TABLE "JobSource" ADD COLUMN     "lastAttemptAt" TIMESTAMP(3);

-- AlterTable
ALTER TABLE "Job" ADD COLUMN     "alertPending" BOOLEAN NOT NULL DEFAULT false,
ADD COLUMN     "watchedBoardId" TEXT;

-- AlterTable
ALTER TABLE "UserPreference" ADD COLUMN     "minStipend" INTEGER;

-- AlterTable
ALTER TABLE "WatchedBoard" ADD COLUMN     "lastSuccessfulPollAt" TIMESTAMP(3);

-- AlterTable
ALTER TABLE "JobAlertDelivery" ADD COLUMN     "attempts" INTEGER NOT NULL DEFAULT 0,
ADD COLUMN     "nextAttemptAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
ADD COLUMN     "status" TEXT NOT NULL DEFAULT 'PENDING',
ALTER COLUMN "sentAt" DROP NOT NULL,
ALTER COLUMN "sentAt" DROP DEFAULT;

-- CreateIndex
CREATE INDEX "Job_watchedBoardId_is_expired_idx" ON "Job"("watchedBoardId", "is_expired");

-- CreateIndex
CREATE INDEX "Job_alertPending_last_checked_idx" ON "Job"("alertPending", "last_checked");

-- CreateIndex
CREATE INDEX "Job_is_expired_posted_date_job_id_idx" ON "Job"("is_expired", "posted_date", "job_id");

-- CreateIndex
CREATE INDEX "JobAlertDelivery_channel_status_nextAttemptAt_idx" ON "JobAlertDelivery"("channel", "status", "nextAttemptAt");

-- AddForeignKey
ALTER TABLE "Job" ADD CONSTRAINT "Job_watchedBoardId_fkey" FOREIGN KEY ("watchedBoardId") REFERENCES "WatchedBoard"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- Existing delivery rows predate the queue. Preserve their historical deduplication.
UPDATE "JobAlertDelivery" SET "status" = 'SENT' WHERE "sentAt" IS NOT NULL;

-- The old ingestion path wrote lastSyncedAt at the start of each attempt.
UPDATE "JobSource" source
SET "lastAttemptAt" = source."lastSyncedAt", "lastSyncedAt" = (
  SELECT MAX(run."finishedAt") FROM "SyncRun" run
  WHERE run."sourceName" = source."name" AND run."status" = 'SUCCESS'
);

-- Adopt listings created before the monitor stored board ownership. Match numeric
-- provider IDs by their existing prefix and hashed IDs by an unambiguous company.
WITH board_matches AS (
  SELECT j."id" AS "jobId", MIN(b."id") AS "boardId"
  FROM "Job" j
  JOIN "WatchedBoard" b ON
    left(j."sourceJobId", length(b."atsType" || '_' || b."boardToken" || '_'))
      = b."atsType" || '_' || b."boardToken" || '_'
    OR (j."sourceJobId" ~ '^[a-f0-9]{24}$' AND j."company_name" = b."companyName")
  WHERE j."source_name" = 'StartupMonitor'
  GROUP BY j."id"
  HAVING COUNT(*) = 1
)
UPDATE "Job" j
SET "watchedBoardId" = board_matches."boardId"
FROM board_matches
WHERE j."id" = board_matches."jobId";

-- Reconcile each existing board on its next complete snapshot.
UPDATE "WatchedBoard" SET "lastContentHash" = NULL;

COMMIT;
