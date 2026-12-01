import crypto from 'crypto';
import { NextRequest } from 'next/server';
import { prisma } from '@/lib/prisma';

/**
 * Generates a cryptographically random 32-byte desktop runner key and its SHA-256 hash.
 */
export function generateRunnerApiKey(): { plaintextKey: string; keyHash: string } {
  const rawHex = crypto.randomBytes(32).toString('hex');
  const plaintextKey = `gc_run_${rawHex}`;
  const keyHash = hashRunnerApiKey(plaintextKey);
  return { plaintextKey, keyHash };
}

export function hashRunnerApiKey(plaintextKey: string): string {
  return crypto.createHash('sha256').update(plaintextKey).digest('hex');
}

/**
 * Authenticates `Authorization: Bearer <runnerApiKey>` against `User.runnerApiKeyHash`.
 */
export async function authenticateRunnerRequest(req: NextRequest) {
  const authHeader = req.headers.get('authorization');
  const token = authHeader?.startsWith('Bearer ') ? authHeader.slice(7).trim() : null;
  if (!token) return null;

  const keyHash = hashRunnerApiKey(token);
  return await prisma.user.findUnique({
    where: { runnerApiKeyHash: keyHash }
  });
}
