import { dispatchTelegramAlertsForJobs } from '@/lib/alerts/dispatchTelegramAlerts';
import { timingSafeSecretEqual } from '@/lib/security';

export const dynamic = 'force-dynamic';
export const maxDuration = 180;

export async function POST(request: Request) {
  const secret = process.env.CRON_SECRET;
  if (!secret) return Response.json({ error: 'CRON_SECRET is not configured' }, { status: 503 });
  const header = request.headers.get('authorization');
  const bearer = header?.startsWith('Bearer ') ? header.slice(7).trim() : null;
  if (!timingSafeSecretEqual(bearer, secret)) return Response.json({ error: 'Unauthorized' }, { status: 401 });
  try {
    return Response.json(await dispatchTelegramAlertsForJobs([], { includeDiscovered: true }));
  } catch (error) {
    console.error('[Job Alerts] Dispatch failed', error);
    return Response.json({ error: 'Could not dispatch job alerts' }, { status: 503 });
  }
}
