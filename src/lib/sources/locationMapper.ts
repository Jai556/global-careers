export interface MappedLocation {
  country: string;
  countryCode: string;
  city: string;
  eligibilityRestriction?: string | null;
}

const COUNTRY_MATCHERS: Array<{
  country: string;
  code: string;
  patterns: RegExp[];
}> = [
  {
    country: 'India',
    code: 'IN',
    patterns: [/\bindia\b/i, /\bbengaluru\b/i, /\bbangalore\b/i, /\bhyderabad\b/i, /\bmumbai\b/i, /\bpune\b/i, /\bchennai\b/i, /\bgurugram\b/i, /\bgurgaon\b/i, /\bnoida\b/i, /\bdelhi\b/i]
  },
  {
    country: 'United States',
    code: 'US',
    patterns: [/\bunited states\b/i, /\bu\.s\.a?\.?\b/i, /\busa\b/i, /\bsan francisco\b/i, /\bnew york\b/i, /\bseattle\b/i, /\baustin\b/i, /\bboston\b/i, /\blos angeles\b/i, /\bchicago\b/i, /\bpalo alto\b/i, /\bmountain view\b/i, /,\s*(ca|ny|wa|tx|ma|il|co|ga)\b/i]
  },
  {
    country: 'United Kingdom',
    code: 'GB',
    patterns: [/\bunited kingdom\b/i, /\blondon\b/i, /\bmanchester\b/i, /\bedinburgh\b/i, /\bcambridge\b/i, /\bbristol\b/i, /\buk\b/i]
  },
  {
    country: 'Germany',
    code: 'DE',
    patterns: [/\bgermany\b/i, /\bberlin\b/i, /\bmunich\b/i, /\bmünchen\b/i, /\bhamburg\b/i, /\bfrankfurt\b/i, /\bstuttgart\b/i]
  },
  {
    country: 'Portugal',
    code: 'PT',
    patterns: [/\bportugal\b/i, /\blisbon\b/i, /\bporto\b/i]
  },
  {
    country: 'Netherlands',
    code: 'NL',
    patterns: [/\bnetherlands\b/i, /\bamsterdam\b/i, /\brotterdam\b/i, /\butrecht\b/i, /\beindhoven\b/i]
  },
  {
    country: 'Japan',
    code: 'JP',
    patterns: [/\bjapan\b/i, /\btokyo\b/i, /\bosaka\b/i, /\byokohama\b/i, /\bfukuoka\b/i, /\bkyoto\b/i]
  },
  {
    country: 'Singapore',
    code: 'SG',
    patterns: [/\bsingapore\b/i]
  },
  {
    country: 'Canada',
    code: 'CA',
    patterns: [/\bcanada\b/i, /\btoronto\b/i, /\bvancouver\b/i, /\bmontreal\b/i, /\bottawa\b/i, /\bwaterloo\b/i]
  },
  {
    country: 'Australia',
    code: 'AU',
    patterns: [/\baustralia\b/i, /\bsydney\b/i, /\bmelbourne\b/i, /\bbrisbane\b/i, /\bperth\b/i]
  },
  {
    country: 'France',
    code: 'FR',
    patterns: [/\bfrance\b/i, /\bparis\b/i, /\blyon\b/i, /\btoulouse\b/i]
  },
  {
    country: 'Switzerland',
    code: 'CH',
    patterns: [/\bswitzerland\b/i, /\bzurich\b/i, /\bzürich\b/i, /\bgeneva\b/i, /\bbasel\b/i]
  },
  {
    country: 'South Korea',
    code: 'KR',
    patterns: [/\bsouth korea\b/i, /\bseoul\b/i, /\bpangyo\b/i, /\bbusan\b/i]
  },
  {
    country: 'Ireland',
    code: 'IE',
    patterns: [/\bireland\b/i, /\bdublin\b/i, /\bcork\b/i]
  },
  {
    country: 'Sweden',
    code: 'SE',
    patterns: [/\bsweden\b/i, /\bstockholm\b/i, /\bgothenburg\b/i]
  },
  {
    country: 'Spain',
    code: 'ES',
    patterns: [/\bspain\b/i, /\bmadrid\b/i, /\bbarcelona\b/i]
  },
  {
    country: 'Italy',
    code: 'IT',
    patterns: [/\bitaly\b/i, /\bmilan\b/i, /\brome\b/i]
  },
  {
    country: 'Poland',
    code: 'PL',
    patterns: [/\bpoland\b/i, /\bwarsaw\b/i, /\bkrak[oó]w\b/i]
  },
  {
    country: 'United Arab Emirates',
    code: 'AE',
    patterns: [/\bdubai\b/i, /\babu dhabi\b/i, /\buae\b/i]
  },
  {
    country: 'China',
    code: 'CN',
    patterns: [/\bchina\b/i, /\bbeijing\b/i, /\bshanghai\b/i, /\bshenzhen\b/i]
  }
];

const REGION_RESTRICTION_REGEX =
  /\b(eu|europe|european union|eea|emea|uki|nordics|north america|latam|americas|apac|timezone|time zone|us only|u\.s\. only|uk only|eu only|germany only)\b/i;

function stripMarkupLite(raw?: string | null): string {
  if (!raw) return '';
  return raw
    .replace(/&lt;/gi, '<')
    .replace(/&gt;/gi, '>')
    .replace(/&amp;/gi, '&')
    .replace(/&nbsp;/gi, ' ')
    .replace(/<[^>]+>/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

/**
 * Extracts explicit residency, city, or regional eligibility restrictions written
 * inside a job description or source location string.
 */
export function extractDescriptionEligibility(description?: string | null): {
  clause: string | null;
  places: string[];
  countries: Array<{ country: string; code: string }>;
  regionHint: string | null;
} {
  const plain = stripMarkupLite(description).slice(0, 5000);
  if (!plain) {
    return { clause: null, places: [], countries: [], regionHint: null };
  }

  const clausePatterns = [
    /(?:successful\s+(?:applicants|candidates)|applicants|candidates|employees|you)\s+(?:are\s+)?(?:required|expected|eligible|must|need)\s+(?:to\s+)?(?:be\s+)?(?:based|located|reside|living|working)\s+(?:in|within|from)\s+([^.;!\n]{3,140})/i,
    /(?:based|located|residing|authorized to work)\s+(?:in|within)\s+([^.;!\n]{3,120})/i,
    /\blocation\s*:\s*([^\n.;]{2,80})/i,
    /\bremote\s*\(([^)]{2,60})\)/i
  ];

  const capturedClauses: string[] = [];
  for (const rx of clausePatterns) {
    const match = plain.match(rx);
    if (match?.[0]) {
      capturedClauses.push(match[0].replace(/\s+/g, ' ').trim());
    }
  }

  const inspectionText = capturedClauses.join(' ; ') || plain.slice(0, 600);
  const countries: Array<{ country: string; code: string }> = [];
  const seenCodes = new Set<string>();
  const places: string[] = [];

  for (const matcher of COUNTRY_MATCHERS) {
    if (matcher.patterns.some(rx => rx.test(inspectionText))) {
      if (!seenCodes.has(matcher.code)) {
        seenCodes.add(matcher.code);
        countries.push({ country: matcher.country, code: matcher.code });
      }
      for (const rx of matcher.patterns) {
        const hit = inspectionText.match(rx);
        if (hit?.[0] && hit[0].length > 2) {
          const formatted = hit[0].replace(/^,\s*/, '').trim();
          if (!places.some(p => p.toLowerCase() === formatted.toLowerCase())) {
            places.push(formatted);
          }
        }
      }
    }
  }

  const regionMatch = inspectionText.match(REGION_RESTRICTION_REGEX);
  const regionHint = regionMatch ? regionMatch[0].trim() : null;

  return {
    clause: capturedClauses[0] || null,
    places,
    countries,
    regionHint
  };
}

function cleanCityDisplay(locationName: string, matchedCountry?: string): string {
  const cleaned = locationName.trim();
  if (!cleaned || /^not specified$/i.test(cleaned)) return 'Unspecified';
  if (matchedCountry && cleaned.toLowerCase() === matchedCountry.toLowerCase()) {
    return matchedCountry;
  }
  return cleaned;
}

/**
 * Normalizes a raw ATS/job-board location string to country, countryCode, and city.
 * Checks description eligibility clauses before ever falling back to Worldwide, and avoids
 * marking ambiguous "Remote" listings as Worldwide when eligibility is unverified.
 */
export function inferMappedLocation(
  locationName?: string | null,
  countryHint?: string | null,
  description?: string | null
): MappedLocation {
  const clean = (locationName || '').trim();
  const isUnrestrictedWorldwideText = /\b(worldwide|anywhere(?:\s+in\s+the\s+world)?|global)\b/i.test(clean);
  const isGenericRemoteText = !clean || /^(?:not specified|remote|remote job|distributed|work from home|wfh|hybrid)$/i.test(clean);

  // 1. Specific country/city inside raw location takes immediate precedence
  if (clean) {
    for (const matcher of COUNTRY_MATCHERS) {
      if (matcher.patterns.some(rx => rx.test(clean))) {
        return {
          country: matcher.country,
          countryCode: matcher.code,
          city: cleanCityDisplay(clean, matcher.country)
        };
      }
    }
  }

  // 2. Inspect description for residency / hub requirements (catches Makersite EU / Berlin / Munich / Stuttgart / London / Porto)
  const descEligibility = extractDescriptionEligibility(description);
  if (descEligibility.countries.length === 1) {
    const only = descEligibility.countries[0];
    return {
      country: only.country,
      countryCode: only.code,
      city: descEligibility.places[0] || cleanCityDisplay(clean, only.country),
      eligibilityRestriction: descEligibility.clause
    };
  }
  if (descEligibility.countries.length > 1) {
    const placeList = descEligibility.places.slice(0, 6).join(', ');
    return {
      country: 'Regional Remote',
      countryCode: 'REGIONAL',
      city: placeList || descEligibility.countries.map(c => c.country).join(', '),
      eligibilityRestriction: descEligibility.clause
    };
  }
  if (descEligibility.regionHint) {
    return {
      country: 'Regional Remote',
      countryCode: 'REGIONAL',
      city: descEligibility.regionHint,
      eligibilityRestriction: descEligibility.clause
    };
  }

  // 3. Explicit Worldwide / Anywhere claim with NO contradictory regional restriction in description
  if (isUnrestrictedWorldwideText) {
    return { country: 'Worldwide', countryCode: 'GLOBAL', city: 'Remote' };
  }

  // 4. Generic Remote / unverified string — never mislabel as Worldwide
  if (isGenericRemoteText || /\bremote\b/i.test(clean)) {
    const rawRegion = !isGenericRemoteText ? clean : '';
    if (REGION_RESTRICTION_REGEX.test(clean)) {
      return { country: 'Regional Remote', countryCode: 'REGIONAL', city: clean };
    }
    return {
      country: 'Remote (Region unspecified)',
      countryCode: 'UNSPEC',
      city: rawRegion || 'Remote (check source)'
    };
  }

  if (countryHint) {
    for (const matcher of COUNTRY_MATCHERS) {
      if (matcher.country.toLowerCase() === countryHint.toLowerCase()) {
        return { country: matcher.country, countryCode: matcher.code, city: clean };
      }
    }
    return { country: countryHint, countryCode: 'UN', city: clean };
  }

  return { country: clean, countryCode: 'UN', city: clean };
}

/**
 * Infers normalized remote/hybrid/on-site status from location and workplace flags.
 */
export function inferRemoteStatus(
  locationName?: string | null,
  workplaceOrCommitment?: string | null,
  isRemoteFlag?: boolean
): 'remote' | 'hybrid' | 'on-site' {
  const combined = `${locationName || ''} ${workplaceOrCommitment || ''}`.toLowerCase();
  if (isRemoteFlag || /\bremote\b/.test(combined)) return 'remote';
  if (/\bhybrid\b/.test(combined)) return 'hybrid';
  return 'on-site';
}
