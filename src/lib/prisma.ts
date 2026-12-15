import { PrismaClient } from '@prisma/client';

const globalForPrisma = globalThis as unknown as {
  prisma: PrismaClient | undefined;
};

/**
 * Ensures pooled PostgreSQL connections (Neon `-pooler.`, Supabase `.pooler.` / `:6543`)
 * include `pgbouncer=true` so Prisma disables prepared statements in transaction-pooling mode.
 */
function buildPrismaOptions() {
  const rawUrl = process.env.DATABASE_URL;
  if (!rawUrl) return undefined;
  try {
    const parsed = new URL(rawUrl);
    const isPooled =
      parsed.hostname.includes('-pooler.') ||
      parsed.hostname.includes('.pooler.') ||
      parsed.port === '6543';
    if (isPooled && !parsed.searchParams.has('pgbouncer')) {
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
