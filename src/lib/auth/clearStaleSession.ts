import { signOut } from 'next-auth/react';

let clearInFlight: Promise<void> | null = null;

/**
 * Evicts a stale client NextAuth JWT cookie once when a session-backed API
 * returns 401 (e.g. after DB replacement or account deletion).
 */
export function handleStaleUnauthorized(statusCode: number): boolean {
  if (statusCode !== 401) return false;
  if (!clearInFlight) {
    clearInFlight = Promise.resolve(signOut({ redirect: false }))
      .then(() => undefined)
      .catch(() => undefined)
      .finally(() => {
        clearInFlight = null;
      });
  }
  return true;
}
