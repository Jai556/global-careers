import { getErrorMessage } from '@/lib/errorMessage';
import type { ApplicationRecord } from '@prisma/client';

/**
 * Client helper to enqueue any job URL into the authenticated user's private Auto-Applier queue.
 */
export async function queueJobForUser(params: {
  company: string;
  title: string;
  url: string;
  jobId?: string;
}): Promise<{ ok: boolean; needsAuth?: boolean; alreadyQueued?: boolean; error?: string; application?: Omit<ApplicationRecord, 'appliedAt' | 'updatedAt'> & { appliedAt: string; updatedAt: string } }> {
  const { company, title, url, jobId } = params;

  try {
    const appRes = await fetch('/api/user/applications', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        jobId,
        company,
        title,
        url,
        status: 'QUEUED'
      })
    });

    const appJson = await appRes.json();
    if (appRes.status === 401) {
      return { ok: false, needsAuth: true, error: appJson.error || 'Please sign in with Google first.' };
    }
    if (!appRes.ok) {
      return { ok: false, error: appJson.error || 'Failed to queue job' };
    }

    return {
      ok: true,
      alreadyQueued: Boolean(appJson.alreadyQueued),
      application: appJson.application
    };
  } catch (err) {
    return { ok: false, error: getErrorMessage(err) || 'Network error while queuing job' };
  }
}
