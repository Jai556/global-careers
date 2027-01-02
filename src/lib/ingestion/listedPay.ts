import { formatPayRange } from '../compensation';
import type { NormalizedJob } from '../sources/types';

interface PayRange {
  min: number;
  max: number;
  currency: string;
  period: 'annual' | 'monthly' | 'hourly' | 'not_disclosed';
  label: string | null;
}
type PayFields = Pick<NormalizedJob, 'salaryDisclosed' | 'salaryMin' | 'salaryMax' | 'salaryCurrency' | 'salaryPeriod' | 'salaryTextOriginal'>;

/** Separates the ranges kept in `salaryTextOriginal` when a job pays differently by place. */
export const PAY_RANGE_SEPARATOR = ' | ';

const COUNTRY_CURRENCY: Record<string, string> = {
  US: 'USD', CA: 'CAD', AU: 'AUD', SG: 'SGD', GB: 'GBP', IN: 'INR', CH: 'CHF',
  DE: 'EUR', FR: 'EUR', NL: 'EUR', IE: 'EUR', ES: 'EUR', IT: 'EUR', PT: 'EUR', BE: 'EUR', AT: 'EUR'
};
/** Yearly pay below this is more likely monthly or hourly, so the period stays unknown. */
const YEARLY_FLOOR: Record<string, number> = { INR: 150_000, JPY: 1_500_000, KRW: 15_000_000 };

function guessPeriod(max: number, currency: string, words: string): PayRange['period'] {
  if (/\bhour(?:ly)?\b|\/\s?hr\b/i.test(words)) return 'hourly';
  if (/\bmonth(?:ly)?\b|\/\s?mo\b/i.test(words)) return 'monthly';
  return max >= (YEARLY_FLOOR[currency] ?? 15_000) ? 'annual' : 'not_disclosed';
}

function combine(ranges: PayRange[], countryCode?: string | null): PayFields | null {
  const unique = ranges.filter((range, i) =>
    ranges.findIndex(r => r.min === range.min && r.max === range.max && r.currency === range.currency && r.label === range.label) === i);
  if (!unique.length) return null;
  const local = COUNTRY_CURRENCY[countryCode || ''];
  const lead = unique.find(range => range.currency === local) ?? unique[0];
  // One headline range cannot mix currencies or periods; the full list keeps every range.
  const same = unique.filter(range => range.currency === lead.currency && range.period === lead.period);
  return {
    salaryDisclosed: true,
    salaryMin: Math.min(...same.map(range => range.min)),
    salaryMax: Math.max(...same.map(range => range.max)),
    salaryCurrency: lead.currency,
    salaryPeriod: lead.period,
    salaryTextOriginal: unique
      .map(range => `${range.label ? `${range.label}: ` : ''}${formatPayRange(range.min, range.max, range.currency)}`)
      .join(PAY_RANGE_SEPARATOR)
  };
}

function tidyLabel(title: string): string | null {
  const text = title.replace(/[\s|]+/g, ' ').replace(/[\s:]+$/, '').replace(/ (?:Annual|Monthly|Hourly)(?: Rate)?(?= Base| Pay|$)/, '').trim();
  const zone = text.match(/^(.*?\b(?:Zone|Tier) \w+(?: \([^)]*\))?)/i);
  if (zone) return zone[1];
  const place = text.match(/\b(?:locations? of|role in|in) (?:the )?([A-Z][^:]{1,80}?)(?: is| are)?$/);
  if (place) return place[1];
  const country = text.match(/^((?:US|USA|UK|[A-Z][a-z]+(?: [A-Z][a-z]+)?))(?: Annual| Base| Pay| Salary)/);
  if (country && !/^(?:Annual|Base|Local|Hourly|Estimated|Expected|Salary|Pay|Location)/.test(country[1])) return country[1];
  return /\b(?:pay|salary|range|compensation|location based)\b/i.test(text) || text.length > 80 ? null : text || null;
}

export interface GreenhousePayInput {
  min_cents?: number | null;
  max_cents?: number | null;
  currency_type?: string | null;
  title?: string | null;
}

/** Pay the employer entered in Greenhouse, one range per zone. */
export function greenhousePay(inputs?: GreenhousePayInput[] | null, countryCode?: string | null): PayFields | null {
  const ranges = (inputs || []).flatMap(input => {
    const min = Math.round((input.min_cents ?? input.max_cents ?? 0) / 100);
    const max = Math.round((input.max_cents ?? input.min_cents ?? 0) / 100);
    const currency = (input.currency_type || '').toUpperCase();
    if (min <= 0 || max < min || max > 2_147_483_647 || !/^[A-Z]{3}$/.test(currency)) return [];
    const title = input.title || '';
    return [{ min, max, currency, period: guessPeriod(max, currency, title), label: tidyLabel(title) }];
  });
  return combine(ranges, countryCode);
}

const MONEY = '(\\d{1,3}(?:,\\d{2,3})+(?:\\.\\d{2})?|\\d{2,3}(?:\\.\\d)?\\s?[kK])';
const MARK = '((?:US|CA|AU|SG|C|A|S)?\\$|£|€|₹|\\b(?:USD|CAD|AUD|SGD|GBP|EUR|INR|CHF)\\s?\\$?)';
const RANGE = new RegExp(`${MARK}\\s?${MONEY}\\s*(?:USD|CAD|AUD|SGD|GBP|EUR|INR|CHF)?\\s*(?:-|–|—|\\bto\\b|\\band\\b)+\\s*(?:${MARK}\\s?)?${MONEY}(?:\\s*(USD|CAD|AUD|SGD|GBP|EUR|INR|CHF)\\b)?`, 'g');
const PAY_WORDS = /\b(?:salary|salaries|pay|compensation|wages?|OTE|on[- ]target earnings|remuneration|gehalt|base range)\b/i;
const NOT_PAY = /\b(?:revenue|ARR|raised|funding|valuation|quota|deals?|contracts?|budgets?|stipend|allowance|bonus of|equity (?:of|worth)|sign[- ]on|relocation|401\(?k)\b[^.]{0,40}$/i;

function amount(text: string): number {
  const number = Number(text.replace(/[,\skK]/g, ''));
  return Math.round(/k/i.test(text) ? number * 1000 : number);
}

function currencyOf(mark: string, suffix: string | undefined, countryCode?: string | null): string | null {
  if (suffix) return suffix;
  const code = mark.replace(/[\s$]/g, '').toUpperCase();
  if (/^[A-Z]{3}$/.test(code)) return code;
  if (mark === '£') return 'GBP';
  if (mark === '€') return 'EUR';
  if (mark === '₹') return 'INR';
  if (code) return { US: 'USD', CA: 'CAD', C: 'CAD', AU: 'AUD', A: 'AUD', SG: 'SGD', S: 'SGD' }[code] ?? null;
  // A bare "$" is only clear when the job's own country uses dollars.
  const local = COUNTRY_CURRENCY[countryCode || ''];
  return local && /^(?:USD|CAD|AUD|SGD)$/.test(local) ? local : null;
}

/** Reads pay from a sentence that plainly states a salary range. Anything less clear is left out. */
export function payFromText(text: string, countryCode?: string | null): PayFields | null {
  const found: (PayRange & { target: boolean })[] = [];
  for (const match of text.matchAll(RANGE)) {
    const before = text.slice(Math.max(0, match.index - 220), match.index);
    const near = before.slice(-110);
    const after = text.slice(match.index + match[0].length, match.index + match[0].length + 45);
    if (!PAY_WORDS.test(before.slice(-180)) && !PAY_WORDS.test(after)) continue;
    if (NOT_PAY.test(near)) continue;
    const currency = currencyOf(match[1].trim(), match[5], countryCode);
    const min = amount(match[2]);
    const max = amount(match[4]);
    if (!currency || max < min || max > min * 5) continue;
    const period = guessPeriod(max, currency, `${near.slice(-60)} ${after.slice(0, 25)}`);
    if (period === 'not_disclosed') continue;
    const target = /\b(?:OTE|on[- ]target)\b[^.]{0,100}$/i.test(near);
    const place = near.match(/\b[Ff]or ([A-Z][^.:;\n]{1,70}?)[- ]based (?:hires|candidates|employees|applicants)/)?.[1]
      ?? near.match(/\b(?:[Zz]one|[Tt]ier) \w+(?= ?[:(–-])[^.\n]{0,60}$/)?.[0].match(/^\w+ \w+/)?.[0]
      ?? null;
    found.push({ min, max, currency, period, target, label: place ?? (target ? 'On-target earnings' : null) });
  }
  // Base salary is the safer headline when a listing also quotes earnings with commission.
  const base = found.filter(range => !range.target);
  return combine(base.length ? [...base, ...found.filter(range => range.target)] : found, countryCode);
}

/** The separate ranges behind a headline, for jobs that list more than one. */
export function listedPayRanges(salaryText?: string | null): string[] {
  const parts = (salaryText || '').split(PAY_RANGE_SEPARATOR).map(part => part.trim()).filter(Boolean);
  return parts.length > 1 || /^[^:]{2,90}: \D{0,4}\d/.test(parts[0] || '') ? parts : [];
}

