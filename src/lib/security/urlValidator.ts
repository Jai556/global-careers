import dns from 'dns';
import { promisify } from 'util';

const lookupAsync = promisify(dns.lookup);

export function isPrivateIp(ip: string): boolean {
  const lower = ip.toLowerCase();
  if (lower === '::1' || lower === '0:0:0:0:0:0:0:1') return true;
  if (lower.startsWith('fc') || lower.startsWith('fd') || lower.startsWith('fe80:')) return true;

  // Handle IPv4-mapped IPv6 addresses like ::ffff:127.0.0.1
  const cleanIp = lower.startsWith('::ffff:') ? lower.slice(7) : lower;
  const parts = cleanIp.split('.').map(Number);
  if (parts.length !== 4 || parts.some(p => Number.isNaN(p) || p < 0 || p > 255)) {
    return cleanIp.includes(':') ? false : true;
  }

  if (parts[0] === 0 || parts[0] === 10 || parts[0] === 127) return true;
  if (parts[0] === 169 && parts[1] === 254) return true;
  if (parts[0] === 172 && parts[1] >= 16 && parts[1] <= 31) return true;
  if (parts[0] === 192 && parts[1] === 168) return true;
  return false;
}

/**
 * Validates that a URL uses HTTP/HTTPS and does not resolve to private, loopback, or link-local IPs.
 */
export async function validateSafeUrl(targetUrl: string): Promise<boolean> {
  try {
    const parsed = new URL(targetUrl);
    if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') return false;
    const hostname = parsed.hostname.toLowerCase();
    if (hostname === 'localhost' || hostname === '0.0.0.0' || hostname === '127.0.0.1' || hostname === '::1') {
      return false;
    }

    const results = await lookupAsync(hostname, { all: true });
    if (!results || results.length === 0) return false;
    return results.every(entry => entry.address && !isPrivateIp(entry.address));
  } catch {
    return false;
  }
}

export function detectAtsFromUrl(url: string): 'greenhouse' | 'lever' | 'ashby' | 'workday' | 'custom' {
  const lower = url.toLowerCase();
  if (lower.includes('greenhouse.io')) return 'greenhouse';
  if (lower.includes('lever.co')) return 'lever';
  if (lower.includes('ashbyhq.com')) return 'ashby';
  if (lower.includes('workdayjobs.com') || lower.includes('myworkday.com')) return 'workday';
  return 'custom';
}

const LOGIN_GATED_PATTERNS = [
  'myworkdayjobs.com',
  'workdayjobs.com',
  'careers.google.com',
  'google.com/about/careers',
  'amazon.jobs',
  'jobs.apple.com',
  'careers.microsoft.com',
  'oraclecloud.com',
  'taleo.net',
  'successfactors.',
  'icims.com'
];

/**
 * Identifies enterprise/login-gated career portals that require candidate account sign-in
 * and cannot be auto-applied by an unauthenticated runner.
 */
export function isLoginGatedPortalUrl(url: string): boolean {
  const lower = (url || '').toLowerCase();
  return LOGIN_GATED_PATTERNS.some(pattern => lower.includes(pattern));
}
