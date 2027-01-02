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

const BASED = String.raw`(?:based|located|resid(?:e|es|ing)|liv(?:e|es|ing)|work(?:ing)?)\s+(?:in|within|from|out of)\b`;
const PERSON = String.raw`(?:candidates?|applicants?|employees|you(?:[’']ll)?)\b`;
/** Wording that says who may apply, as opposed to where an office or a team happens to be. */
const ELIGIBILITY_RULES = [
  new RegExp(String.raw`\b${PERSON}[^.!?]{0,40}\b(?:must|required|expected|eligible|needs?)\b[^.!?]{0,25}\b${BASED}`, 'i'),
  new RegExp(String.raw`\brequires?\b[^.!?]{0,30}\b(?:candidate|applicant)s?\b[^.!?]{0,20}\b${BASED}`, 'i'),
  new RegExp(String.raw`\b(?:candidates|applicants|people|someone)\s+(?:who\s+(?:are|is|live)|currently|already)\s+(?:currently\s+|already\s+)?(?:${BASED}|in\b)`, 'i'),
  new RegExp(String.raw`\bmust\s+(?:currently\s+|already\s+)?(?:be\s+)?(?:currently\s+|already\s+)?${BASED}`, 'i'),
  /\b(?:rights?|authoriz(?:ed|ation)|authoris(?:ed|ation)|eligible|eligibility|permit|permitted)\s+to\s+(?:live\s+and\s+)?work\s+(?:in|within)\b/i,
  /\bmust\s+(?:be|hold|have)\s+(?:an?\s+)?[\w .]{0,30}\b(?:citizen(?:s|ship)?|permanent resident)\b/i,
  /\b(?:not|cannot|can[’']t|don[’']t|unable to|no)\b[^.!?]{0,40}\b(?:visa sponsorship|sponsorship|sponsor)\b/i,
  /\bsponsorship\b[^.!?]{0,25}\b(?:is|are)\s+(?:not|unavailable)\b/i,
  /\bno visas?\b(?!\s+(?:is\s+)?(?:required|needed|necessary))/i,
  /\bwork\s+(?:permit|visa|authori[sz]ation)\s*:/i,
  /\b(?:an?|valid|existing|current)\s+(?:\w+\s+){0,2}work(?:ing)?(?:\s*\/\s*\w+)?\s+(?:permit|visa|authori[sz]ation|rights)\b/i,
  /\bResident in (?:the )?[A-Z]/,
  /\b(?:restricted|limited|only open|open only)\s+to\b[^.!?]{0,40}\b(?:citizens?|nationals?|residents?)\b/i,
  /\b[A-Z][\w.]+\s+citizenship\s+(?:or|and|is|required)\b/,
  /\b(?:eligib\w+|obtain|hold|active|valid|must|requires?)\b[^.!?]{0,40}\bsecurity clearance\b/i,
  /\bsecurity clearance\b[^.!?]{0,20}\b(?:required|needed)\b/i,
  /\b(?:willing|willingness|able|ready|open)\s+to\s+relocate\b/i,
  /\btime ?zones?\s+(?:is\s+|are\s+)?required\b/i,
  /\bonly\s+(?:hire|hiring|accept|accepting|consider|considering)\b[^.!?]{0,60}\b(?:in|from|within)\b/i
];
/** Perks and equal-opportunity text mention applicants and places without limiting who may apply. */
const NOT_A_RULE = /\b(?:benefits?|perks|insurance|regardless of|without regard|equal opportunity|accommodations?|privacy|e-?verify|permit (?:support|assistance))\b/i;
const MAX_NOTE_LENGTH = 260;
/** Some feeds drop the punctuation between lines, so a heading or a new statement can only be seen by its first words. */
const RUN_ON_HEADING = /\s+(?=(?:What (?:you|we|[A-Z]\w*)|Who (?:you|we)|About (?:us|the|you)|Why (?:you|we|join)|We offer|PREFERRED|REQUIRED|Important note|Please note|Available for|Apply for|Details|Our (?:process|team|values)|The [A-Z]\w+ [Yy]ou)\b)/;
const STATEMENT_START = /(?:^|\s)(?:This (?:role|position|job)|Please note|Work (?:permit|authori[sz]ation)|Must|All [Aa]pplicants|Candidates|Applicants|You|We|Some|NO VISA|Based in|Resident in|Eligibility|An? [A-Z]\w+ work permit|[A-Z][\w.]+ citizenship)\b/g;

/** Finds whole sentences that state who may apply. Returns null when the listing has none. */
export function findEligibilityNote(description?: string | null): string | null {
  const sentences = decodeSourceMarkupToText(description)
    .split('\n')
    .filter(line => !line.startsWith('## '))
    .flatMap(line => line.replace(/^•\s*/, '').split(/(?<=[.!?])(?<!\b(?:[A-Z]|e\.g|i\.e|etc)\.)\s+(?=\S)/))
    .flatMap(sentence => sentence.split(RUN_ON_HEADING))
    .map(sentence => sentence.replace(/\*\*/g, '').replace(/[\s\u200b]+/g, ' ').replace(/ ([.,])/g, '$1').trim());

  const found: string[] = [];
  for (const sentence of sentences) {
    const hit = ELIGIBILITY_RULES.map(rule => sentence.match(rule)).find(Boolean);
    if (!hit) continue;
    const statement = dropLeadIn(sentence, hit.index ?? 0, hit[0].length);
    if (NOT_A_RULE.test(statement)) continue;
    const text = shorten(statement);
    if (found.includes(text)) continue;
    if (found.length && found.join(' ').length + text.length > MAX_NOTE_LENGTH) break;
    found.push(text);
    if (found.length === 2) break;
  }
  return found.join(' ') || null;
}

/** Removes unrelated text that a feed ran together with the start of the statement. */
function dropLeadIn(sentence: string, index: number, length: number): string {
  const starts = [...sentence.matchAll(STATEMENT_START)].map(match => match.index).filter(start => start <= index);
  const start = starts.at(-1);
  const statement = start && index > 15 ? sentence.slice(start).trim() : sentence;
  // Never cut a long text before it gets to the rule itself.
  const ruleEnd = index + length - (sentence.length - statement.length);
  return ruleEnd > MAX_NOTE_LENGTH ? '…' + sentence.slice(index).trim() : statement;
}

function shorten(text: string): string {
  if (text.length <= MAX_NOTE_LENGTH) return text;
  return text.slice(0, text.lastIndexOf(' ', MAX_NOTE_LENGTH)).replace(/[\s,;:–-]+$/, '') + '…';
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
  const note = findEligibilityNote(job.job_description);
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
      eligibilityNote: note || (placeSummary ? `The listing names these places: ${placeSummary}.` : 'The listing names a location. Check it before you apply.'),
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
      eligibilityNote: note,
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
    trustBadge: note ? 'Location eligibility noted in source' : 'Location from source',
    eligibilityNote: note,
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
