import crypto from 'crypto';

/**
 * Generates a deterministic SHA-256 hash for a job based on its core identity.
 * Use this when a source doesn't provide a stable ID.
 */
export function generateDeterministicId(sourceName: string, companyName: string, jobTitle: string, applicationUrl: string): string {
  const payload = `${sourceName}|${companyName}|${jobTitle}|${applicationUrl}`;
  return crypto.createHash('sha256').update(payload).digest('hex');
}
