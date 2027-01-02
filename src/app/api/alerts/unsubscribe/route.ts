import { isValidUnsubscribe } from '@/lib/alerts/emailSettings';
import { prisma } from '@/lib/prisma';

export const dynamic = 'force-dynamic';

/**
 * Switches off every email alert for one person, with no sign-in needed.
 * Only POST does this: mail scanners open links, and must not unsubscribe people.
 */
export async function POST(request: Request) {
  const url = new URL(request.url);
  const userId = url.searchParams.get('u') ?? '';
  const token = url.searchParams.get('t') ?? '';
  const fromPage = url.searchParams.get('from') === 'page';
  const answer = (state: 'done' | 'invalid', status: number) =>
    fromPage
      ? new Response(null, { status: 303, headers: { Location: `/unsubscribe?state=${state}` } })
      : Response.json(state === 'done' ? { unsubscribed: true } : { error: 'This link is not valid' }, { status });

  if (!isValidUnsubscribe(userId, token)) return answer('invalid', 400);
  await prisma.savedSearch.updateMany({ where: { userId, alertsEnabled: true }, data: { alertsEnabled: false } });
  return answer('done', 200);
}
