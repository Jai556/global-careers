/** Small facts about a job (type, experience, company), read from the source and never guessed. */

export const EXPERIENCE_NOT_STATED = 'Experience Required';
export const COMPANY_NOT_STATED = 'Company not stated';

const JOB_TYPES = {
  internship: 'Internship',
  contract: 'Contract',
  'part-time': 'Part time',
  'full-time': 'Full time',
  'not-stated': 'Not stated'
} as const;
export type JobTypeKey = keyof typeof JOB_TYPES;

/** Maps any source wording, including German and French, to one of five job types. */
export function jobTypeKey(raw?: string | null): JobTypeKey {
  const text = (raw || '').toLowerCase().replace(/[-_]+/g, ' ');
  if (/\bintern(?:ship)?s?\b|\bco op\b|\bpraktik|(?<!\b(?:early|late|later|growth|mid|seed|multi|any|every|first|next|final|on|main|of|series [a-f]) )\bstage\b(?! (?:manager|hand|tech|design|lead|compan|startup|gate))|\bstagiaire|werkstudent|working student|student college|\/ student/.test(text)) return 'internship';
  if (/full or part|full ?time.*part ?time|part ?time.*full ?time/.test(text)) return 'not-stated';
  if (/part ?time|teilzeit|temps partiel|minijob/.test(text)) return 'part-time';
  if (/freelance|(?<!un)befristet|fixed term|\bcdd\b|dur[ée]e d[ée]termin|contractor|\bcontract(?:ual)?$|temporary|\btemp\b/.test(text.trim())) return 'contract';
  if (/full ?time|vollzeit|temps plein|permanent|unbefristet|open ended|indefinite|\bcdi\b|ind[ée]termin|on roll/.test(text)) return 'full-time';
  return 'not-stated';
}

export function jobTypeLabel(raw?: string | null): string {
  return JOB_TYPES[jobTypeKey(raw)];
}

/** Old listings carry "5+ years (Senior)", which was a guess from the title, even for managers. */
export function experienceLabel(raw?: string | null, missing = 'Not stated'): string {
  const text = (raw || '').trim();
  return !text || text === EXPERIENCE_NOT_STATED || text === '5+ years (Senior)' ? missing : text;
}

export type JobLevel = 'entry' | 'mid' | 'senior';

/** Reads the level some feeds mix into their job types, such as "Entry" or "berufserfahren". */
export function sourceLevel(raw?: string | null): JobLevel | null {
  const text = (raw || '').toLowerCase();
  if (/\bentry\b|berufseinstieg|d[ée]butant/.test(text)) return 'entry';
  if (/\bsenior\b|executive/.test(text) && !/mid-senior/.test(text)) return 'senior';
  if (/\bmid\b/.test(text) && !/mid-senior/.test(text)) return 'mid';
  return null;
}

const WORD_NUMBERS = ['zero', 'one', 'two', 'three', 'four', 'five', 'six', 'seven', 'eight', 'nine', 'ten'];
const YEARS = '(\\d{1,2})\\s*\\+?\\s*(?:(?:-|–|—|to)\\s*(\\d{1,2})\\s*)?\\+?\\s*(?:years?|yrs?)\\b';
const YEARS_RULES = [
  new RegExp(`${YEARS}['’]?[^.;\\n•]{0,90}?\\bexperience\\b`, 'gi'),
  new RegExp(`\\bexperience\\b[^.;\\n•\\d]{0,40}${YEARS}`, 'gi'),
  // "• 15+ years in a data engineering role": a requirement line that never says "experience".
  new RegExp(`(?<=^[•\\-\\s]*(?:(?:at least|minimum(?: of)?|you have|experience:)\\s+)*)${YEARS}\\s+(?:in|as|working|building|leading|managing)\\b`, 'gim')
];
/** "Our 20 years of experience" is about the company, and "5 years is a plus" is not a requirement. */
const ABOUT_COMPANY = /\b(?:our|we have|we've|we bring|company|founded|history|team has|combined|collective|over the (?:last|past)|for (?:over|more than))\b[^.;\n•]{0,45}$/i;
/** "Experience in the past three years" says how recent, not how much. */
const RECENT = /\b(?:past|last|within|previous) \d/i;
const OPTIONAL = /\b(?:preferred|nice[- ]to[- ]have|bonus|a plus|ideally|desirable|advantage)\b/i;

function readYears(text: string): { min: number; max: number | null } | null {
  const plain = text.replace(
    new RegExp(`\\b(${WORD_NUMBERS.join('|')})\\b(?=\\s*(?:\\(\\d+\\)\\s*)?\\+?\\s*(?:or more\\s+)?years?\\b)`, 'gi'),
    word => String(WORD_NUMBERS.indexOf(word.toLowerCase()))
  );
  const found: { min: number; max: number | null }[] = [];
  for (const rule of YEARS_RULES) {
    for (const match of plain.matchAll(rule)) {
      const before = plain.slice(Math.max(0, match.index - 60), match.index);
      const sentence = plain.slice(match.index, match.index + match[0].length + 40).split(/[.;\n•]/)[0];
      const min = Number(match[1]);
      const max = match[2] ? Number(match[2]) : null;
      if (min > 15 || (max !== null && max <= min) || ABOUT_COMPANY.test(before) || RECENT.test(match[0]) || OPTIONAL.test(sentence)) continue;
      found.push({ min, max });
    }
  }
  return found.sort((a, b) => b.min - a.min)[0] ?? null;
}

/** States the experience a listing asks for, or "not stated" when it is silent or contradicts itself. */
export function readExperience(title: string, text: string, level: JobLevel | null = null): string {
  const inTitle = title.match(new RegExp(YEARS, 'i'));
  const junior = /\b(?:graduate|new grad|campus|fresher|early career|entry[- ]level|junior)\b/i.test(title);
  const senior = /\b(?:staff|principal|senior|sr\.?|lead(?! gen)|director|head of|vp)(?![\w-])/i.test(title);

  if (/\b(?:intern|internship|co-op|summer analyst|werkstudent|praktikant\w*)\b/i.test(title)) return '0 years (Intern / Co-Op)';

  const years = inTitle
    ? { min: Number(inTitle[1]), max: inTitle[2] ? Number(inTitle[2]) : null }
    : readYears(text);
  if (years) {
    if ((junior || level === 'entry') && years.min >= 3) return EXPERIENCE_NOT_STATED;
    if (level === 'senior' && (years.max ?? years.min) <= 1) return EXPERIENCE_NOT_STATED;
    if (years.min === 0) return years.max && years.max > 1 ? `0-${years.max} years (Entry-Level)` : '0 years (Graduate / Fresher)';
    return years.max ? `${years.min}-${years.max} years` : `${years.min}+ years`;
  }
  if (junior && (senior || level === 'senior')) return EXPERIENCE_NOT_STATED;
  if (junior) return '0 years (Graduate / Fresher)';
  if (senior) return level === 'entry' ? EXPERIENCE_NOT_STATED : 'Senior level';
  if (level) return { entry: 'Entry level', mid: 'Mid level', senior: 'Senior level' }[level];
  return /\b(?:recent|new) graduates?\b|\bno (?:prior |previous )?experience (?:is )?(?:needed|required|necessary)\b/i.test(text)
    ? '0 years (Graduate / Fresher)'
    : EXPERIENCE_NOT_STATED;
}

/** Spots listings an employer made to try out its job board, such as "SJ_TEST_BUG_BASH_LEVER". */
export function isTestListing(title: string): boolean {
  return /bug[\s_]?bash|(?:^|[a-z0-9])_test(?:_|$)|^test_|^\W*test(?:ing)?(?:\s*\d+)?\W*$|\b(?:test|dummy|fake) (?:job|posting|listing|requisition)\b/i.test(title);
}

const JOB_WORD = /\b(?:engineer|developer|manager|analyst|designer|consultant|specialist|intern|technician)\b/i;
const COMPANY_WORD = /\b(?:gmbh|inc|ltd|llc|ag|se|b\.?v|plc|group|solutions|recruitment|services|consulting|labs?|company|co|kg|sa|sas|pte|limited|corp)\b/i;

/** Some feeds send a job title or a date where the employer's name belongs. */
export function companyName(raw?: string | null): string {
  const name = (raw || '').trim();
  const isDate = /^\d{1,2}[ .]*(?:jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec)[a-z]*\.?(?: \d{2,4})?$/i.test(name);
  const isJobTitle = JOB_WORD.test(name) && !COMPANY_WORD.test(name);
  return !name || isDate || isJobTitle || /^unknown company$/i.test(name) ? COMPANY_NOT_STATED : name;
}

/** Roles that build software, whatever else the title mentions. */
const SOFTWARE_TITLES = [
  'software engineer', 'software developer', 'software development engineer', 'softwareentwickler', 'software-entwickler', 'full stack', 'full-stack',
  'fullstack', 'backend', 'back-end', 'back end', 'frontend', 'front-end', 'front end', 'devops', 'devsecops',
  'site reliability', 'machine learning engineer', 'ml engineer', 'ai engineer', 'data engineer', 'data scientist',
  'web developer', 'android', 'ios engineer', 'ios developer', 'qa engineer', 'test automation', 'programmer', 'cloud engineer'
];
const TECHNICAL_WORDS = ['engineer', 'developer', 'entwickler', 'développeur', 'ingénieur logiciel', 'software architect', 'solution architect', 'cloud architect', 'security architect', 'data architect', 'data analyst', 'machine learning', 'data science'];
/** Other trades that share the words "engineer" and "developer". */
const OTHER_TRADES = [
  'sales', 'account', 'marketing', 'recruit', 'talent', 'customer', 'support engineer', 'support specialist', 'partner', 'business developer', 'business development',
  'counsel', 'legal', 'finance', 'financial', 'solutions engineer', 'solution engineer', 'pre-sales', 'presales', 'gtm', 'growth', 'mechanical', 'electrical', 'electronic',
  'civil', 'structural', 'chemical', 'process engineer', 'manufacturing', 'hardware', 'field', 'quality engineer', 'facilities', 'industrial',
  'construction', 'building', 'maintenance', 'commissioning', 'project engineer', 'rf ', 'signal processing', 'navigation', 'propulsion',
  'production engineer', 'service engineer', 'optical', 'mechatronic', 'power engineer', 'hvac', 'thermal', 'aerospace', 'material', 'instructor', 'curriculum', 'people', 'compensation', 'program manager', 'product manager', 'technical writer',
  'designer', 'silicon', 'circuit', 'eclss', 'service desk'
];
/** Never a software role, even when the title names a software team. */
const OTHER_JOBS = [
  'collection manager', 'sourcer', 'recruiter', 'account executive', 'account manager', 'product manager', 'product marketing',
  'project manager', 'program manager', 'engagement manager', 'sales engineer', 'sales manager'
];

export const SOFTWARE_TITLE_RULE = { always: SOFTWARE_TITLES, words: TECHNICAL_WORDS, except: OTHER_TRADES, never: OTHER_JOBS };

/** Same rule the software role pages use in the database. */
export function isSoftwareTitle(title: string): boolean {
  const text = title.toLowerCase();
  const has = (words: string[]) => words.some(word => text.includes(word));
  return !has(OTHER_JOBS) && (has(SOFTWARE_TITLES) || (has(TECHNICAL_WORDS) && !has(OTHER_TRADES)));
}
