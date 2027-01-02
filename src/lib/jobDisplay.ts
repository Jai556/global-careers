import { extractDescriptionEligibility } from './sources/locationMapper';

export interface DisplayJobLocationInput {
  city?: string | null;
  country?: string | null;
  location?: string | null;
  locationTextOriginal?: string | null;
  remote_status?: string | null;
  job_description?: string | null;
}

export interface EffectiveWorkModeInfo {
  mode: 'remote' | 'hybrid' | 'on-site' | 'uncertain';
  storedMode: 'remote' | 'hybrid' | 'on-site';
  label: string;
  hasConflict: boolean;
  conflictNote: string | null;
}

export interface JobTrustAssessment {
  displayLocation: string;
  trustBadge: string;
  eligibilityNote: string | null;
  restrictedPlaces: string[];
  isWorldwideClaimedButRestricted: boolean;
  workMode: EffectiveWorkModeInfo;
}

export function normalizeWorkModeValue(mode?: string | null): 'remote' | 'hybrid' | 'on-site' {
  const lower = (mode || '').trim().toLowerCase();
  if (lower === 'remote') return 'remote';
  if (lower === 'hybrid') return 'hybrid';
  return 'on-site';
}

/**
 * Reconciles stored `remote_status` against raw location text so contradictory values
 * such as `"United Kingdom - Remote (on-site)"` or `"Remote (on-site)"` are caught honestly.
 */
export function resolveEffectiveWorkMode(job: DisplayJobLocationInput): EffectiveWorkModeInfo {
  const storedMode = normalizeWorkModeValue(job.remote_status);
  const rawLoc = `${job.location || ''} ${job.locationTextOriginal || ''} ${job.city || ''}`.trim();
  const hasRemoteInLocation = /\bremote\b/i.test(rawLoc);
  const hasHybridInLocation = /\bhybrid\b/i.test(rawLoc);
  const hasOnsiteInLocation = /\bon[- ]?site\b/i.test(rawLoc);

  if (storedMode === 'on-site' && hasRemoteInLocation && !hasOnsiteInLocation) {
    return {
      mode: 'uncertain',
      storedMode,
      label: 'Remote mentioned · On-site tag (verify on source)',
      hasConflict: true,
      conflictNote:
        'Source location mentions "Remote", while work-mode metadata is tagged "on-site". Confirm work arrangement on the original job page.'
    };
  }

  if (storedMode === 'on-site' && hasHybridInLocation && !hasOnsiteInLocation) {
    return {
      mode: 'uncertain',
      storedMode,
      label: 'Hybrid mentioned · On-site tag (verify on source)',
      hasConflict: true,
      conflictNote:
        'Source location mentions "Hybrid", while work-mode metadata is tagged "on-site".'
    };
  }

  if (storedMode === 'remote' && hasOnsiteInLocation && !hasRemoteInLocation && !hasHybridInLocation) {
    return {
      mode: 'uncertain',
      storedMode,
      label: 'On-site mentioned · Remote tag (verify on source)',
      hasConflict: true,
      conflictNote:
        'Source location mentions "On-site", while work-mode metadata is tagged "remote".'
    };
  }

  const label = storedMode === 'remote' ? 'Remote' : storedMode === 'hybrid' ? 'Hybrid' : 'On-site';
  return {
    mode: storedMode,
    storedMode,
    label,
    hasConflict: false,
    conflictNote: null
  };
}

function splitLocationParts(value?: string | null): string[] {
  if (!value) return [];
  return value
    .split(/[,•|/\n]+/)
    .map(part => part.trim())
    .filter(Boolean);
}

/**
 * Formats a concise, deduplicated display location from raw location, city, and country fields.
 */
export function formatDisplayLocation(job: DisplayJobLocationInput): string {
  const rawLocation = (job.location || job.locationTextOriginal || '').trim();
  const city = (job.city || '').trim();
  const country = (job.country || '').trim();

  const candidates: string[] = [];
  if (rawLocation && !/^(?:not specified|remote job)$/i.test(rawLocation)) {
    candidates.push(...splitLocationParts(rawLocation));
  } else if (city && !/^remote(?:\s*\(check source\))?$/i.test(city)) {
    candidates.push(...splitLocationParts(city));
  }

  if (country && !/^(?:not specified|remote \(region unspecified\))$/i.test(country)) {
    candidates.push(country);
  }

  const deduped: string[] = [];
  const seen = new Set<string>();
  for (const part of candidates) {
    const norm = part.toLowerCase().replace(/^remote\s*-\s*/i, '').trim();
    if (!norm || seen.has(norm)) continue;
    // Skip substring redundancy when city already includes full location or vice-versa
    if (seen.has(part.toLowerCase())) continue;
    seen.add(norm);
    seen.add(part.toLowerCase());
    deduped.push(part);
  }

  if (deduped.length === 0) {
    return job.remote_status === 'remote' ? 'Remote (region not specified by source)' : 'Location not specified';
  }

  return deduped.join(', ');
}

/**
 * Verifies source eligibility directly against the source location and description
 * without ever trusting an unverified Worldwide tag.
 */
export function assessJobLocationTrust(job: DisplayJobLocationInput): JobTrustAssessment {
  const baseLocation = formatDisplayLocation(job);
  const rawLoc = (job.location || job.locationTextOriginal || '').trim();
  const country = (job.country || '').trim();
  const descInfo = extractDescriptionEligibility(job.job_description);
  const claimsWorldwide = /\bworldwide\b/i.test(country) || /\b(worldwide|anywhere)\b/i.test(rawLoc);
  const isGenericRemote =
    /^(?:remote|remote job|remote \(region unspecified\)|distributed)$/i.test(rawLoc || country) ||
    baseLocation.toLowerCase().startsWith('remote (region not specified');

  const hasSpecificRestriction =
    descInfo.countries.length > 0 || Boolean(descInfo.regionHint) || Boolean(descInfo.clause);

  const workMode = resolveEffectiveWorkMode(job);
  const effectiveModeSuffix = workMode.hasConflict ? 'check work mode on source' : workMode.mode;

  if (claimsWorldwide && hasSpecificRestriction) {
    const placeSummary =
      descInfo.places.length > 0
        ? descInfo.places.slice(0, 6).join(', ')
        : descInfo.regionHint || descInfo.countries.map(c => c.country).join(', ');
    return {
      displayLocation: placeSummary ? `${placeSummary} (${effectiveModeSuffix})` : baseLocation,
      trustBadge: 'Eligibility restricted in source description',
      eligibilityNote: descInfo.clause || `Source text specifies: ${placeSummary}`,
      restrictedPlaces: descInfo.places,
      isWorldwideClaimedButRestricted: true,
      workMode
    };
  }

  if (claimsWorldwide && !hasSpecificRestriction) {
    return {
      displayLocation: 'Worldwide (as stated by source)',
      trustBadge: 'Worldwide stated by source — verify work authorization before applying',
      eligibilityNote: null,
      restrictedPlaces: [],
      isWorldwideClaimedButRestricted: false,
      workMode
    };
  }

  if (isGenericRemote && hasSpecificRestriction) {
    const placeSummary =
      descInfo.places.length > 0
        ? descInfo.places.slice(0, 6).join(', ')
        : descInfo.regionHint || descInfo.countries.map(c => c.country).join(', ');
    return {
      displayLocation: placeSummary ? `${placeSummary} (${effectiveModeSuffix})` : baseLocation,
      trustBadge: 'Location eligibility extracted from source description',
      eligibilityNote: descInfo.clause,
      restrictedPlaces: descInfo.places,
      isWorldwideClaimedButRestricted: false,
      workMode
    };
  }

  if (isGenericRemote) {
    return {
      displayLocation: 'Remote (country/eligibility not confirmed by source)',
      trustBadge: 'Check country eligibility on source',
      eligibilityNote: null,
      restrictedPlaces: [],
      isWorldwideClaimedButRestricted: false,
      workMode
    };
  }

  return {
    displayLocation: baseLocation,
    trustBadge: descInfo.clause ? 'Location eligibility noted in source' : 'Location from source',
    eligibilityNote: descInfo.clause,
    restrictedPlaces: descInfo.places,
    isWorldwideClaimedButRestricted: false,
    workMode
  };
}

/**
 * Formats location and work mode cleanly without contradictory "Remote (on-site)" or duplicate "Remote (remote)" labels.
 */
export function formatLocationAndWorkMode(job: DisplayJobLocationInput): {
  locationText: string;
  workModeLabel: string;
  conflictNote: string | null;
} {
  const trust = assessJobLocationTrust(job);
  let locationText = trust.displayLocation;
  if (trust.workMode.hasConflict) {
    locationText = locationText.replace(/\s*-\s*Remote\b/gi, '').trim() || trust.displayLocation;
  }
  return {
    locationText,
    workModeLabel: trust.workMode.label,
    conflictNote: trust.workMode.conflictNote
  };
}

export function formatUtcShortDate(isoOrDate: string | Date): string {
  const date = typeof isoOrDate === 'string' ? new Date(isoOrDate) : isoOrDate;
  if (Number.isNaN(date.getTime())) return 'Unknown';
  return date.toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC' });
}

export interface StructuredDescriptionSection {
  heading: string | null;
  paragraphs: string[];
  bullets: string[];
}

const KNOWN_SECTION_HEADINGS = [
  "Who You['’]ll Work For",
  "Who we['’]re looking for",
  'About (?:the )?(?:company|role|team|us)',
  'The [Rr]ole',
  'Responsibilities',
  'What [Yy]ou[\'’]?ll [Dd]o',
  'Key Responsibilities',
  'Requirements',
  'Qualifications',
  'Minimum Qualifications',
  'Preferred Qualifications',
  'Nice to [Hh]ave',
  'What [Ww]e [Oo]ffer',
  'Benefits(?: & Perks)?',
  'Compensation',
  'Location(?: & Eligibility)?'
];

const NAMED_ENTITIES: Record<string, string> = {
  amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", nbsp: ' ',
  lsquo: '‘', rsquo: '’', ldquo: '“', rdquo: '”', ndash: '–', mdash: '—',
  hellip: '…', bull: '•', middot: '·', euro: '€', pound: '£', copy: '©', reg: '®', trade: '™',
  eacute: 'é', egrave: 'è', agrave: 'à', uuml: 'ü', ouml: 'ö', auml: 'ä', szlig: 'ß'
};

function decodeEntities(text: string): string {
  return text.replace(/&(?:#x([0-9a-f]{1,6})|#(\d{1,7})|([a-z]+));/gi, (match, hex, dec, name) => {
    if (name) return NAMED_ENTITIES[name] ?? NAMED_ENTITIES[name.toLowerCase()] ?? match;
    const code = hex ? parseInt(hex, 16) : Number(dec);
    if (code === 160) return ' ';
    return code >= 32 && code <= 0x10ffff ? String.fromCodePoint(code) : ' ';
  });
}

export function decodeSourceMarkupToText(raw?: string | null): string {
  if (!raw) return '';
  // Feeds often escape twice, so `&amp;nbsp;` needs a second pass.
  let decoded = decodeEntities(decodeEntities(raw));

  // Remove script/style blocks if present
  decoded = decoded.replace(/<\s*(script|style)[^>]*>[\s\S]*?<\s*\/\s*\1\s*>/gi, '');

  // Convert structural tags to clean line breaks / bullets
  decoded = decoded
    .replace(/<\s*br\s*\/?>/gi, '\n')
    .replace(/<\s*\/?\s*(?:p|div|section|article|tr)\b[^>]*>/gi, '\n')
    .replace(/<\s*h[1-6]\b[^>]*>/gi, '\n## ')
    .replace(/<\s*\/\s*h[1-6]\s*>/gi, '\n')
    .replace(/<\s*li\b[^>]*>/gi, '\n• ')
    .replace(/<\s*\/\s*li\s*>/gi, '')
    .replace(/<\s*\/?\s*(?:ul|ol)\b[^>]*>/gi, '\n')
    .replace(/<[^>]+>/g, '');

  // Promote common inline headings (e.g. "... We want to hear from you! The role: Design, develop...")
  const headingRx = new RegExp(`(?:^|\\s)(${KNOWN_SECTION_HEADINGS.join('|')})\\s*:`, 'g');
  decoded = decoded.replace(headingRx, (_, heading: string) => `\n## ${heading.trim()}\n`);

  // Promote inline bullet points ("...  • Item")
  decoded = decoded.replace(/\s+[•●▪]\s+/g, '\n• ');

  return decoded
    .split(/\r?\n/)
    .map(line => line.replace(/\s+/g, ' ').trim())
    .filter(line => line && !/^(?:##|[•●▪])$/.test(line))
    .join('\n');
}

/**
 * Formats source descriptions into clean, scannable sections with headings and bullets
 * while preserving exact source wording.
 */
export function structureJobDescription(raw?: string | null): StructuredDescriptionSection[] {
  const normalized = decodeSourceMarkupToText(raw);
  if (!normalized) return [];

  const sections: StructuredDescriptionSection[] = [];
  let current: StructuredDescriptionSection = { heading: null, paragraphs: [], bullets: [] };

  const pushCurrent = () => {
    if (current.heading || current.paragraphs.length > 0 || current.bullets.length > 0) {
      sections.push(current);
    }
  };

  for (const line of normalized.split('\n')) {
    if (line.startsWith('## ')) {
      pushCurrent();
      current = { heading: line.slice(3).trim(), paragraphs: [], bullets: [] };
      continue;
    }

    if (/^[•\-*]\s+/.test(line)) {
      current.bullets.push(line.replace(/^[•\-*]\s+/, '').trim());
      continue;
    }

    // If a long dense paragraph under "The role" / "Requirements" contains sentence-delimited duties (> 280 chars), break long walls cleanly into readable bullets or paragraphs
    if (
      current.heading &&
      /(?:role|responsibilities|requirements|qualifications|offer|looking for)/i.test(current.heading) &&
      line.length > 260
    ) {
      const sentences = line
        .split(/(?<=[.!?])\s+(?=[A-Z0-9])/)
        .map(s => s.trim())
        .filter(Boolean);
      if (sentences.length >= 3) {
        current.bullets.push(...sentences);
        continue;
      }
    }

    current.paragraphs.push(line);
  }

  pushCurrent();
  return sections;
}
