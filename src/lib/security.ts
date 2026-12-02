import crypto from 'crypto';

/**
 * Constant-time secret string comparison using SHA-256 digests so
 * length mismatches never throw RangeError or leak secret length via timing.
 * Always fails closed when either string is null/undefined/empty.
 */
export function timingSafeSecretEqual(
  provided: string | null | undefined,
  expected: string | null | undefined
): boolean {
  if (!provided || !expected) {
    return false;
  }

  const providedHash = crypto.createHash('sha256').update(provided, 'utf8').digest();
  const expectedHash = crypto.createHash('sha256').update(expected, 'utf8').digest();
  return crypto.timingSafeEqual(providedHash, expectedHash);
}

/**
 * Checks whether an email matches the comma-separated ADMIN_EMAILS allowlist.
 */
export function isAdminEmail(email?: string | null): boolean {
  if (!email) return false;
  const rawList = process.env.ADMIN_EMAILS || '';
  const allowlist = rawList
    .split(',')
    .map(item => item.trim().toLowerCase())
    .filter(Boolean);
  return allowlist.includes(email.trim().toLowerCase());
}

export function normalizePhoneForFingerprint(phone?: string | null): string {
  return (phone || '').replace(/\D/g, '');
}

export function normalizeLinkedinForFingerprint(linkedin?: string | null): string {
  if (!linkedin) return '';
  return linkedin
    .trim()
    .toLowerCase()
    .replace(/^https?:\/\//, '')
    .replace(/^www\./, '')
    .split(/[?#]/)[0]
    .replace(/\/+$/, '');
}

/**
 * Computes a peppered HMAC-SHA256 anti-abuse fingerprint from normalized
 * phone digits and canonical LinkedIn URL. Fails closed in production if
 * FINGERPRINT_PEPPER is missing.
 */
export function computeFingerprint(phone?: string | null, linkedin?: string | null): string | null {
  const normPhone = normalizePhoneForFingerprint(phone);
  const normLinkedin = normalizeLinkedinForFingerprint(linkedin);

  if (!normPhone && !normLinkedin) {
    return null;
  }

  const pepper =
    process.env.FINGERPRINT_PEPPER ||
    (process.env.NODE_ENV === 'test' ? 'test-only-fingerprint-pepper' : '');

  if (!pepper) {
    throw new Error('FINGERPRINT_PEPPER environment variable is not configured.');
  }

  return crypto
    .createHmac('sha256', pepper)
    .update(`${normPhone}|${normLinkedin}`)
    .digest('hex');
}
