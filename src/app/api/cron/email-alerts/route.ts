import { dispatchEmailAlerts } from '@/lib/alerts/dispatchEmailAlerts';
import { timingSafeSecretEqual } from '@/lib/security';

export const dynamic = 'force-dynamic';
export const maxDuration = 180;

/** Runs once a day from vercel.json, after the job syncs. */
export async function GET(request: Request) {
  const secret = process.env.CRON_SECRET;
  if (!secret) return Response.json({ error: 'CRON_SECRET is not configured' }, { status: 503 });
  const header = request.headers.get('authorization');
  if (!timingSafeSecretEqual(header?.startsWith('Bearer ') ? header.slice(7).trim() : null, secret)) {
    return Response.json({ error: 'Unauthorized' }, { status: 401 });
  }
  try {
    return Response.json(await dispatchEmailAlerts());
  } catch (error) {
    console.error('[Email Alerts] Dispatch failed', error);
    return Response.json({ error: 'Could not send email alerts' }, { status: 503 });
  }
}
