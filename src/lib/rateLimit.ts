import crypto from 'crypto';
import { NextRequest } from 'next/server';
import { prisma } from '@/lib/prisma';

export interface RateLimitParams {
  key: string;
  limit: number;
  windowMs: number;
}

export interface RateLimitResult {
  allowed: boolean;
  remaining: number;
  limit: number;
  resetAt: Date;
  retryAfterSeconds: number;
}

/**
 * Atomic PostgreSQL serverless rate limiter backed by RateLimitBucket.
 * Safe across multi-region / multi-instance Vercel serverless invocations.
 */
export async function checkRateLimit({
  key,
  limit,
  windowMs
}: RateLimitParams): Promise<RateLimitResult> {
  const safeWindowMs = Math.max(1000, Math.floor(windowMs));

  const rows = await prisma.$queryRaw<Array<{ count: number; resetAt: Date }>>`
    INSERT INTO "RateLimitBucket" ("key", "count", "resetAt")
    VALUES (${key}, 1, NOW() + (${safeWindowMs} * INTERVAL '1 millisecond'))
    ON CONFLICT ("key") DO UPDATE SET
      "count" = CASE
        WHEN "RateLimitBucket"."resetAt" <= NOW() THEN 1
        ELSE "RateLimitBucket"."count" + 1
      END,
      "resetAt" = CASE
        WHEN "RateLimitBucket"."resetAt" <= NOW() THEN NOW() + (${safeWindowMs} * INTERVAL '1 millisecond')
        ELSE "RateLimitBucket"."resetAt"
      END
    RETURNING "count", "resetAt";
  `;

  const row = rows[0] || { count: 1, resetAt: new Date(Date.now() + safeWindowMs) };
  const resetAt = new Date(row.resetAt);
  const allowed = Number(row.count) <= limit;
  const remaining = Math.max(0, limit - Number(row.count));
  const retryAfterSeconds = Math.max(1, Math.ceil((resetAt.getTime() - Date.now()) / 1000));

  return {
    allowed,
    remaining,
    limit,
    resetAt,
    retryAfterSeconds
  };
}

export function extractClientIp(request: NextRequest): string {
  const forwarded = request.headers.get('x-forwarded-for');
  if (forwarded) {
    const firstHop = forwarded.split(',')[0]?.trim();
    if (firstHop) return firstHop;
  }
  return request.headers.get('x-real-ip')?.trim() || 'unknown';
}

export function createRateLimitHeaders(result: RateLimitResult): Record<string, string> {
  const headers: Record<string, string> = {
    'X-RateLimit-Limit': String(result.limit),
    'X-RateLimit-Remaining': String(result.remaining)
  };
  if (!result.allowed) {
    headers['Retry-After'] = String(result.retryAfterSeconds);
  }
  return headers;
}

export interface DbLeaseHandle {
  acquired: boolean;
  release: () => Promise<void>;
}

/**
 * Acquires a transaction-pooler-safe distributed lease backed by RateLimitBucket.
 * Session-level pg_advisory_lock pins locks onto backend pooler connections and can
 * remain orphaned across Supavisor/PgBouncer transaction multiplexing.
 */
export async function acquireDbLease(
  key: string,
  ttlMs: number
): Promise<DbLeaseHandle> {
  const safeTtlMs = Math.max(5_000, Math.floor(ttlMs));
  const ownerToken = crypto.randomInt(1, 2_000_000_000);

  const rows = await prisma.$queryRaw<Array<{ key: string }>>`
    INSERT INTO "RateLimitBucket" ("key", "count", "resetAt")
    VALUES (${key}, ${ownerToken}, NOW() + (${safeTtlMs} * INTERVAL '1 millisecond'))
    ON CONFLICT ("key") DO UPDATE SET
      "count" = ${ownerToken},
      "resetAt" = NOW() + (${safeTtlMs} * INTERVAL '1 millisecond')
    WHERE "RateLimitBucket"."resetAt" <= NOW()
    RETURNING "key";
  `;

  const acquired = rows.length > 0;
  return {
    acquired,
    release: async () => {
      if (!acquired) return;
      await prisma.$executeRaw`
        DELETE FROM "RateLimitBucket"
        WHERE "key" = ${key} AND "count" = ${ownerToken}
      `.catch(() => {});
    }
  };
}
