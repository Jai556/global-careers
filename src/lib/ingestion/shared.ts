import crypto from 'crypto';

/**
 * Generates a deterministic SHA-256 hash for a job based on its core identity.
 * Use this when a source doesn't provide a stable ID.
 */
export function generateDeterministicId(
  sourceName: string,
  companyName: string,
  jobTitle: string,
  applicationUrl: string
): string {
  const payload = `${sourceName}|${companyName}|${jobTitle}|${applicationUrl}`;
  return crypto.createHash('sha256').update(payload).digest('hex');
}

/**
 * Combines a per-request timeout AbortController with an optional parent AbortSignal
 * so cron-level 45s adapter timeouts cleanly abort underlying sockets.
 */
export function createCombinedSignal(parentSignal?: AbortSignal, timeoutMs = 15000): {
  signal: AbortSignal;
  cleanup: () => void;
} {
  const controller = new AbortController();
  const timeoutId = setTimeout(() => controller.abort(new Error(`Request timed out after ${timeoutMs}ms`)), timeoutMs);

  const onParentAbort = () => controller.abort(parentSignal?.reason);
  if (parentSignal) {
    if (parentSignal.aborted) {
      controller.abort(parentSignal.reason);
    } else {
      parentSignal.addEventListener('abort', onParentAbort, { once: true });
    }
  }

  return {
    signal: controller.signal,
    cleanup: () => {
      clearTimeout(timeoutId);
      if (parentSignal) {
        parentSignal.removeEventListener('abort', onParentAbort);
      }
    }
  };
}
