import crypto from 'node:crypto';
import { timingSafeSecretEqual } from '@/lib/security';
import { SITE_URL } from '@/lib/siteUrl';

/**
 * Resend only delivers to other people from a domain you have verified, so a key
 * without your own sender address is not enough to switch email alerts on.
 */
export function emailAlertSender(): { key: string; from: string } | null {
  const key = process.env.RESEND_API_KEY?.trim();
  const from = process.env.RESEND_FROM_EMAIL?.trim();
  return key && from && !/@resend\.dev\b/i.test(from) && signingSecret() ? { key, from } : null;
}

const signingSecret = () => process.env.AUTH_SECRET || process.env.NEXTAUTH_SECRET || '';

/** Proves an unsubscribe link came from our email, so nobody can switch off someone else's alerts. */
const unsubscribeToken = (userId: string) =>
  crypto.createHmac('sha256', signingSecret()).update(`unsubscribe-email-alerts:${userId}`).digest('hex');

export const isValidUnsubscribe = (userId: string, token: string) =>
  Boolean(userId && signingSecret()) && timingSafeSecretEqual(token, unsubscribeToken(userId));

export function unsubscribeUrls(userId: string) {
  const query = new URLSearchParams({ u: userId, t: unsubscribeToken(userId) });
  return { oneClick: `${SITE_URL}/api/alerts/unsubscribe?${query}`, page: `${SITE_URL}/unsubscribe?${query}` };
}
