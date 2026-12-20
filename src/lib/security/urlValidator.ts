import { lookup } from 'node:dns/promises';
import { BlockList, isIP } from 'node:net';

const nonPublic = new BlockList();
for (const [address, bits] of [
  ['0.0.0.0', 8], ['10.0.0.0', 8], ['100.64.0.0', 10], ['127.0.0.0', 8],
  ['169.254.0.0', 16], ['172.16.0.0', 12], ['192.0.0.0', 24], ['192.0.2.0', 24],
  ['192.168.0.0', 16], ['198.18.0.0', 15], ['198.51.100.0', 24], ['203.0.113.0', 24],
  ['224.0.0.0', 3]
] as const) nonPublic.addSubnet(address, bits);
for (const [address, bits] of [
  ['2001::', 23], ['2001:db8::', 32], ['2002::', 16], ['3fff::', 20]
] as const) nonPublic.addSubnet(address, bits, 'ipv6');
const globalIpv6 = new BlockList();
globalIpv6.addSubnet('2000::', 3, 'ipv6');

export function isPrivateIp(ip: string): boolean {
  const family = isIP(ip);
  if (family === 4) return nonPublic.check(ip);
  if (family === 6) return !globalIpv6.check(ip, 'ipv6') || nonPublic.check(ip, 'ipv6');
  return true;
}

export function parsePublicHttpUrl(value: string): URL | null {
  try {
    const url = new URL(value);
    if (!['http:', 'https:'].includes(url.protocol) || url.username || url.password || url.port) return null;
    const hostname = url.hostname.replace(/^\[|\]$/g, '');
    if (isIP(hostname) && isPrivateIp(hostname)) return null;
    if (!hostname.includes('.') && !isIP(hostname)) return null;
    return url;
  } catch {
    return null;
  }
}

export async function resolvePublicUrl(url: URL) {
  const hostname = url.hostname.replace(/^\[|\]$/g, '');
  const addresses = await lookup(hostname, { all: true });
  if (!addresses.length || addresses.some(entry => isPrivateIp(entry.address))) {
    throw new Error('Career page destination is unavailable');
  }
  return addresses[0];
}

export async function validateSafeUrl(targetUrl: string): Promise<boolean> {
  const url = parsePublicHttpUrl(targetUrl);
  if (!url) return false;
  try {
    await resolvePublicUrl(url);
    return true;
  } catch {
    return false;
  }
}

export function detectAtsFromUrl(url: string): 'greenhouse' | 'lever' | 'ashby' | 'workday' | 'custom' {
  const hostname = parsePublicHttpUrl(url)?.hostname.toLowerCase() ?? '';
  if (/(^|\.)greenhouse\.io$/.test(hostname)) return 'greenhouse';
  if (/(^|\.)lever\.co$/.test(hostname)) return 'lever';
  if (/(^|\.)ashbyhq\.com$/.test(hostname)) return 'ashby';
  if (/(^|\.)(myworkdayjobs|workdayjobs|myworkday)\.com$/.test(hostname)) return 'workday';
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
