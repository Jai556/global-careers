'use client';

export type FunnelStepName = 'search' | 'detail' | 'apply' | 'save' | 'return';

const LAST_VISIT_DAY_KEY = 'gc_last_visit_utc_day';
const SENT_RETURN_DAY_KEY = 'gc_return_sent_utc_day';
const SENT_SESSION_DETAIL_KEY = 'gc_detail_sent_ids';

function hasOptedOutOfAnalytics(): boolean {
  if (typeof window === 'undefined' || typeof navigator === 'undefined') return true;
  if (navigator.doNotTrack === '1') return true;
  const gpc = (navigator as Navigator & { globalPrivacyControl?: boolean }).globalPrivacyControl;
  if (gpc === true) return true;
  return false;
}

function postFunnelEvent(step: FunnelStepName) {
  if (hasOptedOutOfAnalytics()) return;
  const payload = JSON.stringify({ step });
  try {
    if (typeof navigator.sendBeacon === 'function') {
      const blob = new Blob([payload], { type: 'application/json' });
      if (navigator.sendBeacon('/api/analytics/funnel', blob)) {
        return;
      }
    }
  } catch {
    // Fall back to keepalive fetch
  }

  try {
    void fetch('/api/analytics/funnel', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: payload,
      keepalive: true
    });
  } catch {
    // Analytics must never interrupt navigation
  }
}

/**
 * Records an anonymous aggregate daily count for a funnel milestone.
 * Stores no cookies, IP addresses, user IDs, or personal search terms.
 */
export function trackFunnelStep(step: FunnelStepName, dedupeKey?: string) {
  if (typeof window === 'undefined' || hasOptedOutOfAnalytics()) return;

  if (step === 'detail' && dedupeKey) {
    try {
      const raw = sessionStorage.getItem(SENT_SESSION_DETAIL_KEY);
      const seen: string[] = raw ? JSON.parse(raw) : [];
      if (Array.isArray(seen) && seen.includes(dedupeKey)) {
        return;
      }
      const next = [dedupeKey, ...(Array.isArray(seen) ? seen : [])].slice(0, 50);
      sessionStorage.setItem(SENT_SESSION_DETAIL_KEY, JSON.stringify(next));
    } catch {
      // Proceed even if sessionStorage is unavailable
    }
  }

  postFunnelEvent(step);
}

/**
 * Records one anonymous aggregate 'return' increment when local browser storage indicates
 * a prior UTC day visit before today, without identifying individual users.
 */
export function recordReturnVisitIfNewDay() {
  if (typeof window === 'undefined' || hasOptedOutOfAnalytics()) return;
  try {
    const todayUtc = new Date().toISOString().slice(0, 10);
    const previousDay = localStorage.getItem(LAST_VISIT_DAY_KEY);
    const sentReturnDay = localStorage.getItem(SENT_RETURN_DAY_KEY);

    if (previousDay && previousDay !== todayUtc && sentReturnDay !== todayUtc) {
      localStorage.setItem(SENT_RETURN_DAY_KEY, todayUtc);
      postFunnelEvent('return');
    }

    if (previousDay !== todayUtc) {
      localStorage.setItem(LAST_VISIT_DAY_KEY, todayUtc);
    }
  } catch {
    // Ignore storage errors (e.g., private browsing modes)
  }
}
