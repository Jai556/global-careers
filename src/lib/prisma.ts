import { PrismaClient } from '@prisma/client';

const globalForPrisma = globalThis as unknown as {
  prisma: PrismaClient | undefined;
};

/**
 * Ensures pooled PostgreSQL connections (e.g. Neon `-pooler`) include `pgbouncer=true`
 * so Prisma disables prepared statements that fail in transaction-pooling mode.
 */
function buildPrismaOptions() {
  const rawUrl = process.env.DATABASE_URL;
  if (!rawUrl) return undefined;
  try {
    const parsed = new URL(rawUrl);
    if (parsed.hostname.includes('-pooler.') && !parsed.searchParams.has('pgbouncer')) {
      parsed.searchParams.set('pgbouncer', 'true');
      return { datasources: { db: { url: parsed.toString() } } };
    }
  } catch {
    // Ignore non-URL placeholders during build-time static analysis
  }
  return undefined;
}

export const prisma =
  globalForPrisma.prisma ??
  new PrismaClient(buildPrismaOptions());

globalForPrisma.prisma = prisma;
