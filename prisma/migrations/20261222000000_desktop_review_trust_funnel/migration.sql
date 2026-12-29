-- Default UserPreference alerts to strict opt-in (false)
ALTER TABLE "UserPreference" ALTER COLUMN "alertsEnabled" SET DEFAULT false;

-- SavedSearch for retaining filter criteria and optional opt-in alerts
CREATE TABLE "SavedSearch" (
    "id" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "queryParams" JSONB NOT NULL,
    "alertsEnabled" BOOLEAN NOT NULL DEFAULT false,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "SavedSearch_pkey" PRIMARY KEY ("id")
);

CREATE INDEX "SavedSearch_userId_createdAt_idx" ON "SavedSearch"("userId", "createdAt");

ALTER TABLE "SavedSearch" ADD CONSTRAINT "SavedSearch_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- Privacy-conscious anonymous daily funnel aggregate counts (no PII, cookies, or IPs)
CREATE TABLE "FunnelDailyMetric" (
    "id" TEXT NOT NULL,
    "day" TEXT NOT NULL,
    "step" TEXT NOT NULL,
    "count" INTEGER NOT NULL DEFAULT 0,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "FunnelDailyMetric_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "FunnelDailyMetric_day_step_key" ON "FunnelDailyMetric"("day", "step");
CREATE INDEX "FunnelDailyMetric_day_idx" ON "FunnelDailyMetric"("day");
