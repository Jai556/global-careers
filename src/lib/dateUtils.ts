/**
 * Computes whole calendar/24h days elapsed between a past timestamp and now.
 */
export function daysSince(input: Date | string | number): number {
  const ts = input instanceof Date ? input.getTime() : new Date(input).getTime();
  if (!Number.isFinite(ts)) return 0;
  return Math.max(0, Math.floor((Date.now() - ts) / (1000 * 60 * 60 * 24)));
}

/**
 * Formats an elapsed day duration in plain English (e.g. "Today", "1 day ago", "4 days ago").
 */
export function formatDaysAgo(input: Date | string | number): string {
  const days = daysSince(input);
  if (days === 0) return 'Today';
  if (days === 1) return '1 day ago';
  return `${days} days ago`;
}
