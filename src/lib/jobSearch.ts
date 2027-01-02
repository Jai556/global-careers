import { SOFTWARE_TITLE_RULE } from './jobFacts';
import type { Prisma } from '@prisma/client';
import { parsePayThreshold } from './compensation';
import {
  convertInrToTargetCurrency,
  FALLBACK_RATES_TO_INR,
  formatCompactCurrencyAmount,
  getCurrencySymbol,
  type DisplayCurrency
} from './currency';

export type JobSearchParams = Record<string, string | string[] | undefined>;
export const RESULTS_PER_PAGE = 24;

export interface ActiveFilterChip {
  key: string;
  label: string;
  valueLabel: string;
}

export interface RoleLandingDefinition {
  slug: string;
  title: string;
  description: string;
  filterParams: Record<string, string>;
}

export const SEO_ROLE_LANDINGS: RoleLandingDefinition[] = [
  {
    slug: 'python-backend-engineer',
    title: 'Python Backend Engineer Jobs',
    description: 'Live Python, Django, FastAPI, and backend engineering roles with a link to the original listing, and pay when the employer shares it.',
    filterParams: { skill: 'Python', tech: 'true' }
  },
  {
    slug: 'remote-software-jobs',
    title: 'Remote Software Engineering Jobs',
    description: 'Remote software jobs with a link to the original listing, the dates it was posted and last seen, and pay when the employer shares it.',
    filterParams: { remote: 'remote', tech: 'true' }
  },
  {
    slug: 'frontend-react-engineer',
    title: 'React & Frontend Engineer Jobs',
    description: 'Frontend, React, TypeScript, and UI engineering roles across global tech teams and startups.',
    filterParams: { skill: 'React', tech: 'true' }
  },
  {
    slug: 'full-stack-engineer',
    title: 'Full Stack Software Engineer Jobs',
    description: 'Full-stack product engineering positions across modern web stacks, with experience and location shown when the employer states them.',
    filterParams: { skill: 'Full Stack', tech: 'true' }
  },
  {
    slug: 'graduate-fresher-software-jobs',
    title: 'Graduate & Entry-Level Tech Jobs',
    description: 'Junior, graduate, and early-career software engineering opportunities filtered from live company boards.',
    filterParams: { experience: 'graduate', tech: 'true' }
  },
  {
    slug: 'software-internships',
    title: 'Software Engineering Internships',
    description: 'Live software and technical internships with monthly pay shown in your currency where disclosed.',
    filterParams: { experience: 'intern', tech: 'true' }
  },
  {
    slug: 'visa-sponsorship-tech-jobs',
    title: 'Tech Jobs Mentioning Visa Sponsorship',
    description: 'International engineering roles that mention visa sponsorship or relocation assistance in the source listing.',
    filterParams: { visa: 'true', tech: 'true' }
  },
  {
    slug: 'startup-software-jobs',
    title: 'Startup Engineering Jobs',
    description: 'Open roles directly from tracked startup career boards on Greenhouse, Lever, and Ashby.',
    filterParams: { startup: 'true', tech: 'true' }
  }
];

const intern: Prisma.JobWhereInput = {
  OR: [
    { job_type: { in: ['intern', 'internship', 'co-op'] } },
    ...(['job_title', 'experience_required'] as const).flatMap(field => ['intern', 'internship', 'co-op'].flatMap(token => [
      { [field]: { equals: token, mode: 'insensitive' as const } },
      { [field]: { startsWith: token + ' ', mode: 'insensitive' as const } },
      { [field]: { endsWith: ' ' + token, mode: 'insensitive' as const } },
      { [field]: { contains: ' ' + token + ' ', mode: 'insensitive' as const } }
    ]))
  ]
};
/** Matches a year range only at the start of a word, so "0 years" never finds "10 years". */
const experienceStartsWith = (value: string) =>
  [{ startsWith: value }, { contains: ' ' + value }, { contains: '(' + value }].map(match => ({
    experience_required: { ...match, mode: 'insensitive' as const }
  }));
const graduate: Prisma.JobWhereInput = {
  OR: [
    ...['0 years', '0-1'].flatMap(experienceStartsWith),
    ...['fresher', 'graduate', 'new grad'].map(value => ({
      experience_required: { contains: value, mode: 'insensitive' as const }
    })),
    ...['graduate', 'fresher', 'new grad'].map(value => ({
      job_title: { contains: value, mode: 'insensitive' as const }
    }))
  ]
};

export const FRESHER_VIEWS = { all: 'All', india: 'India', remote: 'Remote', interns: 'Internships' } as const;
export type FresherView = keyof typeof FRESHER_VIEWS;

export function getFresherView(value: unknown): FresherView {
  return typeof value === 'string' && Object.hasOwn(FRESHER_VIEWS, value) ? (value as FresherView) : 'all';
}

/** Jobs in India or remote that accept no experience: graduate roles, internships and ranges that start at 0. */
export function fresherWhere(view: FresherView): Prisma.JobWhereInput {
  const india: Prisma.JobWhereInput = { country: 'India' };
  const remote: Prisma.JobWhereInput = { remote_status: 'remote' };
  const place = view === 'india' ? india : view === 'remote' ? remote : { OR: [india, remote] };
  const level = view === 'interns' ? intern : { OR: [graduate, intern, ...experienceStartsWith('0-')] };
  return { is_expired: false, AND: [place, level] };
}

/** Companies often post one opening several times. Keeps the first of each, so pass newest first. */
export function withoutRepeats<T extends { job_title: string; company_name: string; location: string | null }>(jobs: T[]): T[] {
  const seen = new Set<string>();
  return jobs.filter(job => {
    const key = [job.job_title, job.company_name, job.location ?? ''].map(part => part.trim().toLowerCase()).join('|');
    return !seen.has(key) && seen.add(key);
  });
}

const titleHas = (words: string[]) => words.map(word => ({ job_title: { contains: word, mode: 'insensitive' as const } }));
/** Database form of `isSoftwareTitle`, so it also covers jobs saved before the rule existed. */
const softwareOnly: Prisma.JobWhereInput = {
  NOT: { OR: titleHas(SOFTWARE_TITLE_RULE.never) },
  OR: [
    ...titleHas(SOFTWARE_TITLE_RULE.always),
    { AND: [{ OR: titleHas(SOFTWARE_TITLE_RULE.words) }, { NOT: { OR: titleHas(SOFTWARE_TITLE_RULE.except) } }] }
  ]
};

function payRange(minimum: number, periods: string[]): Prisma.JobWhereInput {
  return {
    salary_disclosed: true,
    salary_period: { in: periods },
    OR: [
      { salary_inr_max: { gte: minimum } },
      { salary_inr_max: null, salary_inr_min: { gte: minimum } }
    ]
  };
}

function buildSkillVariants(rawSkill: string): string[] {
  const trimmed = rawSkill.trim();
  const titleCased = trimmed
    .split(/\s+/)
    .map(w => (w ? w[0].toUpperCase() + w.slice(1).toLowerCase() : ''))
    .join(' ');
  return Array.from(new Set([trimmed, trimmed.toLowerCase(), trimmed.toUpperCase(), titleCased].filter(Boolean)));
}

export function jobSearchWhere(params: JobSearchParams): Prisma.JobWhereInput {
  const where: Prisma.JobWhereInput = { is_expired: false };
  const criteria: Prisma.JobWhereInput[] = [];
  const annual = parsePayThreshold(params.minSalary);
  const monthly = parsePayThreshold(params.minStipend);
  const country = typeof params.country === 'string' ? params.country.trim() : '';
  const remote = typeof params.remote === 'string' ? params.remote.toLowerCase().trim() : '';
  const rawSkill = typeof params.skill === 'string' ? params.skill.trim().slice(0, 120) : '';
  if (country) where.country = country;
  if (typeof params.company === 'string' && params.company) where.company_name = params.company.slice(0, 200);
  if (remote) where.remote_status = ['onsite', 'on-site'].includes(remote) ? { in: ['onsite', 'on-site'] } : remote;
  if (params.startup === 'true') where.is_startup = true;
  if (params.tech === 'true') criteria.push(softwareOnly);
  if (params.visa === 'true') where.visa_sponsorship = true;
  if (params.salaryDisclosed === 'true') {
    where.salary_disclosed = true;
    criteria.push({
      OR: [
        { salary_min: { not: null } },
        { salary_max: { not: null } }
      ]
    });
  }
  if (params.experience === 'intern') criteria.push(intern);
  if (params.experience === 'graduate' || params.experience === 'fresher') criteria.push(graduate);
  if (params.experience === 'entry') {
    criteria.push({ OR: [
      graduate,
      ...['1 year', '1+', '1-2', '0-2'].flatMap(experienceStartsWith),
      ...['entry', 'junior'].map(value => ({
        experience_required: { contains: value, mode: 'insensitive' as const }
      })),
      { job_title: { contains: 'junior', mode: 'insensitive' } }
    ] });
  }
  if (params.experience === 'experienced') criteria.push({ NOT: [graduate, intern] });
  if (annual) {
    criteria.push({ NOT: intern, OR: [
      payRange(annual, ['annual', 'year', 'yearly']),
      payRange(Math.ceil(annual / 12), ['monthly', 'month'])
    ] });
  }
  if (monthly) criteria.push(intern, payRange(monthly, ['month', 'monthly']));
  if (rawSkill) {
    const skillVariants = buildSkillVariants(rawSkill);
    criteria.push({
      OR: [
        { company_name: { contains: rawSkill, mode: 'insensitive' } },
        { job_title: { contains: rawSkill, mode: 'insensitive' } },
        { skills: { hasSome: skillVariants } },
        ...(rawSkill.length >= 2 ? [{ location: { contains: rawSkill, mode: 'insensitive' as const } }] : [])
      ]
    });
  }
  if (criteria.length) where.AND = criteria;
  return where;
}

export function getResultsPage(value: unknown) {
  const page = Number(value);
  return Number.isInteger(page) && page > 0 ? Math.min(page, 100_000) : 1;
}

export const JOB_LIST_SELECT = {
  job_id: true,
  job_title: true,
  company_name: true,
  company_website: true,
  company_logo_url: true,
  country_code: true,
  country: true,
  city: true,
  location: true,
  locationTextOriginal: true,
  remote_status: true,
  salary_disclosed: true,
  salary_min: true,
  salary_max: true,
  salary_currency: true,
  salary_period: true,
  salary_inr_min: true,
  salary_inr_max: true,
  experience_required: true,
  skills: true,
  job_type: true,
  source_name: true,
  application_url: true,
  posted_date: true,
  last_checked: true,
  lastSeenAt: true,
  visa_sponsorship: true,
  is_expired: true,
  is_startup: true
} as const satisfies Prisma.JobSelect;

const EXPERIENCE_LABELS: Record<string, string> = {
  intern: 'Internship',
  graduate: 'Graduate / Fresher',
  fresher: 'Fresher',
  entry: 'Entry Level (0-2 yrs)',
  experienced: 'Experienced (2+ yrs)'
};

const REMOTE_LABELS: Record<string, string> = {
  remote: 'Remote Only',
  hybrid: 'Hybrid',
  'on-site': 'On-site',
  onsite: 'On-site'
};

export function buildActiveFilterChips(
  params: URLSearchParams | JobSearchParams,
  currency: DisplayCurrency = 'INR',
  ratesToInr: Record<string, number> = FALLBACK_RATES_TO_INR
): ActiveFilterChip[] {
  const get = (key: string): string => {
    if (params instanceof URLSearchParams) return params.get(key) || '';
    const v = params[key];
    return typeof v === 'string' ? v : '';
  };

  const effectiveCurrency = currency === 'ORIGINAL' ? 'USD' : currency;
  const chips: ActiveFilterChip[] = [];
  const skill = get('skill').trim();
  const country = get('country').trim();
  const remote = get('remote').trim();
  const minSalary = get('minSalary').trim();
  const minStipend = get('minStipend').trim();
  const experience = get('experience').trim();
  const company = get('company').trim();

  if (skill) chips.push({ key: 'skill', label: 'Keyword', valueLabel: skill });
  if (company) chips.push({ key: 'company', label: 'Company', valueLabel: company });
  if (country) chips.push({ key: 'country', label: 'Country', valueLabel: country });
  if (remote) chips.push({ key: 'remote', label: 'Work Model', valueLabel: REMOTE_LABELS[remote.toLowerCase()] || remote });
  if (minSalary) {
    const inrVal = Number(minSalary);
    const localVal =
      effectiveCurrency === 'INR'
        ? inrVal
        : convertInrToTargetCurrency(inrVal, effectiveCurrency, ratesToInr) ?? inrVal;
    const formatted = formatCompactCurrencyAmount(localVal, effectiveCurrency);
    chips.push({ key: 'minSalary', label: 'Min Pay', valueLabel: `${formatted} / yr` });
  }
  if (minStipend) {
    const inrVal = Number(minStipend);
    const localVal =
      effectiveCurrency === 'INR'
        ? inrVal
        : convertInrToTargetCurrency(inrVal, effectiveCurrency, ratesToInr) ?? inrVal;
    const symbol = getCurrencySymbol(effectiveCurrency);
    chips.push({
      key: 'minStipend',
      label: 'Min Stipend',
      valueLabel: `${symbol}${localVal.toLocaleString(effectiveCurrency === 'INR' ? 'en-IN' : 'en-US')}+ / mo`
    });
  }
  if (experience) chips.push({ key: 'experience', label: 'Experience', valueLabel: EXPERIENCE_LABELS[experience] || experience });
  if (get('startup') === 'true') chips.push({ key: 'startup', label: 'Type', valueLabel: 'Startups Only' });
  if (get('tech') === 'true') chips.push({ key: 'tech', label: 'Roles', valueLabel: 'Software jobs' });
  if (get('visa') === 'true') chips.push({ key: 'visa', label: 'Visa', valueLabel: 'Visa / Relocation' });
  if (get('salaryDisclosed') === 'true') chips.push({ key: 'salaryDisclosed', label: 'Pay', valueLabel: 'Disclosed Salary' });

  return chips;
}

export function buildJobsUrl(filters: Record<string, string | undefined | null>, basePath = '/jobs'): string {
  const qs = new URLSearchParams();
  for (const [k, v] of Object.entries(filters)) {
    if (typeof v === 'string' && v.trim()) {
      qs.set(k, v.trim());
    }
  }
  const str = qs.toString();
  return str ? `${basePath}?${str}` : basePath;
}
