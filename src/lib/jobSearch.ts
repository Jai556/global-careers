import type { Prisma } from '@prisma/client';
import { parsePayThreshold } from './compensation';

export type JobSearchParams = Record<string, string | string[] | undefined>;
export const RESULTS_PER_PAGE = 24;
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
const graduate: Prisma.JobWhereInput = {
  OR: [
    ...['0 years', '0-1', 'fresher', 'graduate', 'new grad'].map(value => ({
      experience_required: { contains: value, mode: 'insensitive' as const }
    })),
    ...['graduate', 'fresher', 'new grad'].map(value => ({
      job_title: { contains: value, mode: 'insensitive' as const }
    }))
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

export function jobSearchWhere(params: JobSearchParams): Prisma.JobWhereInput {
  const where: Prisma.JobWhereInput = { is_expired: false };
  const criteria: Prisma.JobWhereInput[] = [];
  const annual = parsePayThreshold(params.minSalary);
  const monthly = parsePayThreshold(params.minStipend);
  const country = typeof params.country === 'string' ? params.country : '';
  const remote = typeof params.remote === 'string' ? params.remote.toLowerCase() : '';
  const skill = typeof params.skill === 'string' ? params.skill.trim().toLowerCase().slice(0, 120) : '';
  if (country) where.country = country;
  if (typeof params.company === 'string' && params.company) where.company_name = params.company.slice(0, 200);
  if (remote) where.remote_status = ['onsite', 'on-site'].includes(remote) ? { in: ['onsite', 'on-site'] } : remote;
  if (params.startup === 'true') where.is_startup = true;
  if (params.visa === 'true') where.visa_sponsorship = true;
  if (params.salaryDisclosed === 'true') where.salary_disclosed = true;
  if (params.experience === 'intern') criteria.push(intern);
  if (params.experience === 'graduate' || params.experience === 'fresher') criteria.push(graduate);
  if (params.experience === 'entry') {
    criteria.push({ OR: [
      graduate,
      ...['1 year', '0-2', 'entry', 'junior'].map(value => ({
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
  if (skill) criteria.push({ OR: [
    { company_name: { contains: skill, mode: 'insensitive' } },
    { job_title: { contains: skill, mode: 'insensitive' } },
    { skills: { has: skill } }
  ] });
  if (criteria.length) where.AND = criteria;
  return where;
}

export function getResultsPage(value: unknown) {
  const page = Number(value);
  return Number.isInteger(page) && page > 0 ? Math.min(page, 100_000) : 1;
}
