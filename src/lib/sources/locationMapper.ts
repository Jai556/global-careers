export interface MappedLocation {
  country: string;
  countryCode: string;
  city: string;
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
    patterns: [/\bunited states\b/i, /\bu\.s\.a?\.?\b/i, /\bsan francisco\b/i, /\bnew york\b/i, /\bseattle\b/i, /\baustin\b/i, /\bboston\b/i, /\blos angeles\b/i, /\bchicago\b/i, /\bpalo alto\b/i, /\bmountain view\b/i, /,\s*(ca|ny|wa|tx|ma|il|co|ga)\b/i]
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
    country: 'United Arab Emirates',
    code: 'AE',
    patterns: [/\bdubai\b/i, /\babu dhabi\b/i, /\buae\b/i]
  }
];

/**
 * Normalizes a raw ATS/job-board location string to country, countryCode, and city.
 */
export function inferMappedLocation(locationName?: string | null, countryHint?: string | null): MappedLocation {
  const clean = (locationName || '').trim();
  if (!clean) {
    if (countryHint) {
      return { country: countryHint, countryCode: 'UN', city: countryHint };
    }
    return { country: 'Worldwide', countryCode: 'GLOBAL', city: 'Remote' };
  }

  for (const matcher of COUNTRY_MATCHERS) {
    if (matcher.patterns.some(rx => rx.test(clean))) {
      return { country: matcher.country, countryCode: matcher.code, city: clean };
    }
  }

  if (/\b(remote|worldwide|anywhere|distributed)\b/i.test(clean)) {
    return { country: 'Worldwide', countryCode: 'GLOBAL', city: 'Remote' };
  }

  if (countryHint) {
    for (const matcher of COUNTRY_MATCHERS) {
      if (matcher.country.toLowerCase() === countryHint.toLowerCase()) {
        return { country: matcher.country, countryCode: matcher.code, city: clean };
      }
    }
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
