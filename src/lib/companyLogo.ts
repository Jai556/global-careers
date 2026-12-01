/**
 * Shared company logo resolution helpers (Logo.dev + deterministic monogram fallback).
 */

const KNOWN_ATS_HOSTS = new Set([
  'boards.greenhouse.io',
  'job-boards.greenhouse.io',
  'jobs.lever.co',
  'jobs.ashbyhq.com',
  'app.ashbyhq.com',
  'remotive.com',
  'www.arbeitnow.com',
  'arbeitnow.com',
  'adzuna.com',
  'www.adzuna.com'
]);

/**
 * Extracts a clean employer root domain from `company_website` or `apply_url`
 * while avoiding ATS aggregator hostnames when a company website isn't set.
 */
export function extractCompanyDomain(
  companyWebsite?: string | null,
  applyUrl?: string | null
): string | null {
  const candidates = [companyWebsite, applyUrl];

  for (const raw of candidates) {
    if (!raw || typeof raw !== 'string') continue;
    const trimmed = raw.trim();
    if (!trimmed) continue;

    try {
      const normalized = /^https?:\/\//i.test(trimmed) ? trimmed : `https://${trimmed}`;
      const parsed = new URL(normalized);
      let host = parsed.hostname.toLowerCase().replace(/^www\./, '');

      // For ATS links without a custom companyWebsite, infer company domain only if obvious?
      // Otherwise skip generic ATS hosts so monogram fallback renders cleanly.
      if (KNOWN_ATS_HOSTS.has(host) || KNOWN_ATS_HOSTS.has(parsed.hostname.toLowerCase())) {
        continue;
      }

      if (host.includes('.')) {
        return host;
      }
    } catch {
      // Ignore malformed URL candidates
    }
  }

  return null;
}

/**
 * Builds a Logo.dev image URL when `NEXT_PUBLIC_LOGO_DEV_TOKEN` is configured.
 * Returns `null` when no token or domain is available so UI falls back to monogram cleanly.
 */
export function buildCompanyLogoUrl(
  companyWebsite?: string | null,
  applyUrl?: string | null,
  size = 64
): string | null {
  const token = process.env.NEXT_PUBLIC_LOGO_DEV_TOKEN;
  if (!token) return null;

  const domain = extractCompanyDomain(companyWebsite, applyUrl);
  if (!domain) return null;

  return `https://img.logo.dev/${encodeURIComponent(domain)}?token=${encodeURIComponent(token)}&size=${size}`;
}

/**
 * Deterministic color palette and initials for monogram fallbacks.
 */
const MONOGRAM_COLORS = [
  '#2563eb', '#0284c7', '#059669', '#7c3aed',
  '#db2777', '#ea580c', '#0d9488', '#4f46e5'
];

export function getCompanyMonogram(companyName: string): { initials: string; backgroundColor: string } {
  const words = (companyName || 'Company')
    .replace(/[^a-zA-Z0-9\s]/g, ' ')
    .trim()
    .split(/\s+/)
    .filter(Boolean);

  const initials =
    words.length >= 2
      ? `${words[0][0]}${words[1][0]}`.toUpperCase()
      : (words[0]?.slice(0, 2) || 'CO').toUpperCase();

  let hash = 0;
  for (let i = 0; i < companyName.length; i++) {
    hash = ((hash << 5) - hash + companyName.charCodeAt(i)) | 0;
  }
  const color = MONOGRAM_COLORS[Math.abs(hash) % MONOGRAM_COLORS.length];

  return { initials, backgroundColor: color };
}
