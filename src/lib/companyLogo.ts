/**
 * Shared company logo resolution helpers (Logo.dev + deterministic monogram fallback).
 */
import { STARTUP_BOARDS_SEED } from '../data/startupBoardsSeed';

/** Hosting services, job aggregators and this site: their address says nothing about the employer. */
const SHARED_JOB_HOST =
  /(^|\.)(greenhouse\.io|lever\.co|ashbyhq\.com|careerpuck\.com|remotive\.com|globalcareers\.page|(adzuna|arbeitnow)(\.[a-z]{2,3}){1,2})$/;

export function isSharedJobHost(host: string): boolean {
  return SHARED_JOB_HOST.test(host.toLowerCase());
}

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
      const host = parsed.hostname.toLowerCase().replace(/^www\./, '');

      // For ATS links without a custom companyWebsite, infer company domain only if obvious?
      // Otherwise skip generic ATS hosts so monogram fallback renders cleanly.
      if (isSharedJobHost(host)) {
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
  const token = process.env.NEXT_PUBLIC_LOGO_DEV_TOKEN?.trim();
  if (!token) return null;

  const domain = extractCompanyDomain(companyWebsite, applyUrl);
  if (!domain) return null;

  return `https://img.logo.dev/${encodeURIComponent(domain)}?token=${encodeURIComponent(token)}&size=${size}`;
}

const KNOWN_WEBSITE_BY_NAME: Record<string, string> = (() => {
  const map: Record<string, string> = {
    datadog: 'datadoghq.com',
    google: 'google.com',
    meta: 'meta.com',
    microsoft: 'microsoft.com',
    amazon: 'amazon.com',
    apple: 'apple.com',
    netflix: 'netflix.com',
    uber: 'uber.com',
    atlassian: 'atlassian.com',
    swiggy: 'swiggy.com',
    zomato: 'zomato.com',
    flipkart: 'flipkart.com',
    zerodha: 'zerodha.com',
    phonepe: 'phonepe.com',
    paytm: 'paytm.com',
    linkedin: 'linkedin.com'
  };
  for (const seed of STARTUP_BOARDS_SEED) {
    if (seed.companyName && seed.website) {
      map[seed.companyName.toLowerCase().trim()] = seed.website.toLowerCase().trim();
    }
    if (seed.boardToken && seed.website) {
      map[seed.boardToken.toLowerCase().trim()] = seed.website.toLowerCase().trim();
    }
  }
  return map;
})();

/**
 * Infers a company's root domain from its saved name or career board URL
 * (for Target Companies / tracked cards where a separate companyWebsite isn't stored).
 */
export function inferCompanyWebsiteFromNameOrUrl(
  companyName?: string | null,
  careerUrl?: string | null
): string | null {
  const direct = extractCompanyDomain(null, careerUrl);
  if (direct) return direct;

  const cleanName = (companyName || '').toLowerCase().trim();
  if (cleanName && KNOWN_WEBSITE_BY_NAME[cleanName]) {
    return KNOWN_WEBSITE_BY_NAME[cleanName];
  }

  if (careerUrl) {
    try {
      const parsed = new URL(/^https?:\/\//i.test(careerUrl) ? careerUrl : `https://${careerUrl}`);
      const firstSeg = parsed.pathname.split('/').filter(Boolean)[0]?.toLowerCase().trim();
      if (firstSeg && KNOWN_WEBSITE_BY_NAME[firstSeg]) {
        return KNOWN_WEBSITE_BY_NAME[firstSeg];
      }
    } catch {
      // Ignore malformed career URL
    }
  }

  return null;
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
