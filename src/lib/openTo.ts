import { WORLD_COUNTRIES } from '@/data/worldCountries';
import { inferMappedLocation } from '@/lib/sources/locationMapper';

/** Whether someone living in a country can apply, using only what the listing says. */
export type OpenTo = 'open' | 'closed' | 'unknown';

export const COUNTRY_COOKIE_NAME = 'gc_country';
/** The visitor asked to see jobs from everywhere, so nothing is judged against one country. */
export const ALL_COUNTRIES = 'ALL';

const NAMES = new Map(WORLD_COUNTRIES);

export const isCountryCode = (value: unknown): value is string => typeof value === 'string' && NAMES.has(value);
export const countryName = (code: string) => NAMES.get(code) ?? '';

/** Names that read wrong without an article, as in "Open to the United States". */
const NEEDS_THE = new Set(['US', 'GB', 'AE', 'NL', 'PH', 'BS', 'GM', 'MV', 'CF', 'DO']);
export const countryInText = (code: string) => (NEEDS_THE.has(code) ? 'the ' : '') + countryName(code);

const codes = (list: string) => list.split(' ');
const EU = codes('AT BE BG HR CY CZ DK EE FI FR DE GR HU IE IT LV LT LU MT NL PL PT RO SK SI ES SE');
const EEA = [...EU, 'IS', 'LI', 'NO'];
const EUROPE = [...EEA, ...codes('GB CH AL AD BA BY MD MC ME MK RS RU SM UA VA TR GE AM')];
const AFRICA = codes('DZ AO BJ BW BF BI CV CM CF TD KM CG CD CI DJ EG GQ ER SZ ET GA GM GH GN GW KE LS LR LY MG MW ML MR MU MA MZ NA NE NG RW ST SN SC SL SO ZA SS SD TZ TG TN UG ZM ZW');
const MIDDLE_EAST = codes('AE BH CY EG IR IQ IL JO KW LB OM PS QA SA SY TR YE');
const ASIA = codes('AF BD BT BN KH CN HK IN ID JP KZ KP KR KG LA MO MY MV MN MM NP PK PH SG LK TW TJ TH TL TM UZ VN');
const OCEANIA = codes('AU NZ FJ KI MH FM NR PW PG WS SB TO TV VU');
const NORTH_AMERICA = ['US', 'CA', 'MX'];
const LATAM = codes('AR BO BR BZ CL CO CR CU DO EC SV GT HN HT JM MX NI PA PY PE PR TT UY VE GY SR BS BB');

const REGIONS: Array<[RegExp, string[]]> = [
  [/\bEMEA\b/, [...EUROPE, ...MIDDLE_EAST, ...AFRICA]],
  [/\b(?:EEA|European Economic Area)\b/i, EEA],
  [/\b(?:EU|European Union)\b/, EU],
  [/\bEurope\b/i, EUROPE],
  [/\bDACH\b/, ['DE', 'AT', 'CH']],
  [/\bNordics?\b/i, ['DK', 'FI', 'IS', 'NO', 'SE']],
  [/\bBenelux\b/i, ['BE', 'NL', 'LU']],
  [/\bUKI\b|\bUK ?& ?I\b/, ['GB', 'IE']],
  [/\bAPAC\b|\bAsia[- ]Pacific\b/i, [...ASIA, ...OCEANIA]],
  [/\bAsia\b(?![- ]Pacific)/i, ASIA],
  [/\bANZ\b/, ['AU', 'NZ']],
  [/\b(?:LATAM|Latin America|South America)\b/i, LATAM],
  [/\bNorth America\b/i, NORTH_AMERICA],
  [/\b(?:AMER|Americas)\b/i, [...NORTH_AMERICA, ...LATAM]],
  [/\bMENA\b/, [...MIDDLE_EAST, ...codes('DZ EG LY MA TN')]],
  [/\bMiddle East\b/i, MIDDLE_EAST],
  [/(?<!South )\bAfrica\b/i, AFRICA]
];

const US_STATES =
  'Alabama|Alaska|Arizona|Arkansas|California|Colorado|Connecticut|Delaware|Florida|Hawaii|Idaho|Illinois|Indiana|Iowa|Kansas|Kentucky|Louisiana|Maine(?!-)|Maryland|Massachusetts|Michigan|Minnesota|Mississippi|Missouri|Montana|Nebraska|Nevada|New Hampshire|New Jersey|New Mexico|North Carolina|North Dakota|Ohio|Oklahoma|Oregon|Pennsylvania|Rhode Island|South Carolina|South Dakota|Tennessee|Texas|Utah|Vermont|Virginia|Washington|West Virginia|Wisconsin|Wyoming';
/** Other ways listings write a country. Checked before the plain names, so "New Jersey" never reads as Jersey. */
const ALIASES: Array<[string, RegExp]> = [
  ['US', new RegExp(String.raw`\b(?:USA?|U\.S\.(?:A\.)?|United States(?: of America)?|${US_STATES})(?![\w])`)],
  ['GB', /\b(?:UK|U\.K\.|Great Britain|England|Scotland|Wales|Northern Ireland)(?!\w)/],
  ['AE', /\b(?:UAE|U\.A\.E\.|Dubai|Abu Dhabi)(?!\w)/],
  ['KR', /(?<!North )\bKorea\b/],
  ['CZ', /\bCzech Republic\b/],
  ['TR', /\bTürkiye\b/],
  ['NL', /\bHolland\b/],
  ['CI', /\bCôte d.Ivoire\b/]
];
/** Cities that are often listed without their country. They place a job, but never prove who else may apply. */
const CITIES: Array<[string, RegExp]> = [
  ['US', /\b(?:NYC|New York|SF|Washington,? D\.?C\.?)(?!\w)|,\s*(?:AL|AK|AZ|AR|CA|CT|FL|GA|HI|IA|ID|KS|KY|LA|MA|MD|ME|MI|MN|MO|MS|MT|NC|ND|NE|NH|NJ|NM|NV|NY|OH|OK|OR|PA|RI|SC|SD|TN|TX|UT|VA|VT|WA|WI|WV|WY|DC)\b/],
  ['IL', /\bTel Aviv\b/i],
  ['RS', /\bBelgrade\b/i],
  ['RO', /\bBucharest\b/i],
  ['IS', /\bReykjav[ií]k\b/i],
  ['BR', /\bS[ãa]o Paulo\b/i],
  ['PH', /\bManila\b/i],
  ['DK', /\bCopenhagen\b/i],
  ['CZ', /\bPrague\b/i],
  ['HU', /\bBudapest\b/i],
  ['AT', /\bVienna\b(?!,\s*V)/i],
  ['BE', /\bBrussels\b/i],
  ['KE', /\bNairobi\b/i],
  ['NG', /\bLagos\b/i],
  ['VN', /\b(?:Hanoi|Ho Chi Minh)\b/i],
  ['ID', /\bJakarta\b/i],
  ['MY', /\bKuala Lumpur\b/i],
  ['TH', /\bBangkok\b/i],
  ['TW', /\bTaipei\b/i],
  ['CO', /\bBogot[áa]\b/i],
  ['AR', /\bBuenos Aires\b/i]
];
/** Longest first, so "Papua New Guinea" is never read as Guinea. */
const NAME_PATTERNS: Array<[string, RegExp]> = [...WORLD_COUNTRIES]
  .sort(([, a], [, b]) => b.length - a.length)
  .map(([code, name]) => [code, new RegExp(String.raw`(?<![\p{L}])${name.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}(?![\p{L}])`, 'giu')]);

/** Countries a text names. A US state counts as the United States, so Georgia is only a country outside US listings. */
export function countriesNamed(text: string, { storedCode = '' } = {}): Set<string> {
  const found = new Set<string>();
  let rest = text;
  for (const [code, pattern] of ALIASES) {
    const all = new RegExp(pattern.source, pattern.flags + 'g');
    if (all.test(rest)) {
      found.add(code);
      rest = rest.replace(new RegExp(pattern.source, pattern.flags + 'g'), ' ; ');
    }
  }
  for (const [code, pattern] of NAME_PATTERNS) {
    pattern.lastIndex = 0;
    if (!pattern.test(rest)) continue;
    rest = rest.replace(pattern, ' ; ');
    if (code === 'GE' && (found.has('US') || storedCode === 'US')) continue;
    found.add(code);
  }
  return found;
}

export interface OpenToInput {
  country: string;
  country_code: string;
  location: string;
  remote_status: string;
}

/** In "Toronto, ON, CA" the last part is Canada, not California. */
const listedPlace = (job: OpenToInput) => (job.location || '').replace(/,\s*(?:ON|BC|QC|AB|MB|SK|NS|NB|NL|PE),\s*(?:CA|CAN)\b/g, ', Canada');

/** Whether the listed place itself points to a country, by name or by a well-known city. */
const placedIn = (place: string, code: string) =>
  inferMappedLocation(place).countryCode === code || CITIES.some(([c, pattern]) => c === code && pattern.test(place));

const readPlaces = (job: OpenToInput) => {
  const stored = (job.country_code || '').toUpperCase();
  const text = listedPlace(job);
  const named = countriesNamed(`${text} ; ${stored === 'UN' ? job.country : ''}`, { storedCode: stored });
  // The saved country is sometimes guessed from the description. When the listed place names another country, that place wins.
  const clashes = isCountryCode(stored) && named.size > 0 && !named.has(stored);
  return { stored: clashes && !placedIn(text, stored) ? '' : stored, named };
};

/** True when the job itself is in the country, as opposed to remote work that is open to it. */
export function isInCountry(job: OpenToInput, code: string): boolean {
  const { stored, named } = readPlaces(job);
  return stored === code || named.has(code) || (!isCountryCode(stored) && CITIES.some(([c, pattern]) => c === code && pattern.test(listedPlace(job))));
}

/** Decides from the location fields alone, so lists, filters and the job page always agree. */
export function openTo(job: OpenToInput, code: string): OpenTo {
  const text = job.location || '';
  if (isInCountry(job, code)) return 'open';
  const { stored, named } = readPlaces(job);

  // A country or region in the saved record means the description narrowed the "worldwide" claim.
  if (!named.size && /\b(?:worldwide|global|anywhere)\b/i.test(text)) return ['GLOBAL', 'UNSPEC'].includes(stored) ? 'open' : 'unknown';
  if (job.remote_status !== 'remote' && !/\bremote\b/i.test(text)) return 'unknown';

  const regions = REGIONS.filter(([pattern]) => pattern.test(text));
  if (regions.some(([, members]) => members.includes(code))) return 'open';
  return regions.length || named.size ? 'closed' : 'unknown';
}

/** Rules that stop people who live elsewhere, as opposed to rules about time zones or relocating. */
const LIVING_RULE = /\b(?:based|located|resid\w+|liv(?:e|es|ing)|resident|citizen\w*|nationals?)\b|\b(?:authori[sz]\w+|rights?|eligib\w+|permit\w*)\s+to\s+(?:live\s+and\s+)?work\b|\bwork(?:ing)?\s+(?:permit|visa|authori[sz]ation|rights)\b/i;
const NO_SPONSOR = /\b(?:not|cannot|can[’']t|don[’']t|unable to|no)\b[^.!?]{0,40}\bsponsor|\bsponsorship\b[^.!?]{0,25}\b(?:not|unavailable)\b|\bno visas?\b/i;

/** Adds what the "Who can apply" sentence says, for the job page. Never overrules a job in the person's own country. */
export function openToWithNote(job: OpenToInput, code: string, note: string | null): { status: OpenTo; reason: string } {
  const status = openTo(job, code);
  const place = countryInText(code);
  const stored = job.country_code.toUpperCase();
  const here = isInCountry(job, code);
  if (note && !here) {
    const named = countriesNamed(note);
    const regions = REGIONS.filter(([pattern]) => pattern.test(note));
    const included = named.has(code) || regions.some(([, members]) => members.includes(code));
    if (LIVING_RULE.test(note) && !/\brelocat/i.test(note) && (named.size || regions.length) && !included) {
      return { status: 'closed', reason: 'The listing says who can apply. See the note below.' };
    }
    if (NO_SPONSOR.test(note) && status === 'unknown' && job.remote_status !== 'remote' && (isCountryCode(stored) || countriesNamed(job.location).size)) {
      return { status: 'closed', reason: 'The job is in another country and the employer does not sponsor visas.' };
    }
  }
  if (status === 'open') return { status, reason: here ? `The listing names ${place}.` : 'The listing covers your region or the whole world.' };
  if (status === 'closed') return { status, reason: 'The listing is remote, but only names other places.' };
  return { status, reason: `The listing does not say if people in ${place} can apply.` };
}

export const openToLabel = (status: OpenTo, code: string) =>
  status === 'open' ? `Open to ${countryInText(code)}` : status === 'closed' ? `Not open to ${countryInText(code)}` : `Open to ${countryInText(code)}: not stated`;
