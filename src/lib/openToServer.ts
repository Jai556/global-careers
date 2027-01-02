import type { Prisma } from '@prisma/client';
import { unstable_cache } from 'next/cache';
import { cookies, headers } from 'next/headers';
import { prisma } from './prisma';
import { ALL_COUNTRIES, COUNTRY_COOKIE_NAME, isCountryCode, openTo, type OpenTo, type OpenToInput } from './openTo';

/**
 * The country the visitor chose, else the one their connection comes from.
 * Returns '' when it is unknown and 'ALL' when they chose every country.
 */
export async function getViewerCountry(): Promise<string> {
  const [cookieStore, headerList] = await Promise.all([cookies(), headers()]);
  const chosen = cookieStore.get(COUNTRY_COOKIE_NAME)?.value;
  if (chosen === ALL_COUNTRIES || isCountryCode(chosen)) return chosen;
  const detected = (headerList.get('x-vercel-ip-country') || headerList.get('cf-ipcountry') || '').toUpperCase();
  return isCountryCode(detected) ? detected : '';
}

/** About a thousand distinct places cover every job, so the rules run on these instead of on each job. */
const getPlaces = unstable_cache(
  async (): Promise<OpenToInput[]> =>
    prisma.job.groupBy({ by: ['country', 'country_code', 'location', 'remote_status'], where: { is_expired: false } })
      .then(rows => rows.map(({ country, country_code, location, remote_status }) => ({ country, country_code, location, remote_status }))),
  ['job-places'],
  { revalidate: 1800 }
);

/** Turns the same rule that labels each job into a database filter. */
export function placesToWhere(places: OpenToInput[], keep: (place: OpenToInput, status: OpenTo) => boolean, code: string): Prisma.JobWhereInput {
  const groups = new Map<string, { base: Omit<OpenToInput, 'location'>; locations: string[] }>();
  for (const place of places) {
    if (!keep(place, openTo(place, code))) continue;
    const { location, ...base } = place;
    const key = JSON.stringify(base);
    const group = groups.get(key) ?? { base, locations: [] };
    group.locations.push(location);
    groups.set(key, group);
  }
  // Prisma ignores an empty OR inside AND, which would return every job instead of none.
  if (!groups.size) return { job_id: { in: [] } };
  return { OR: [...groups.values()].map(({ base, locations }) => ({ ...base, location: { in: locations } })) };
}

export async function openToWhere(
  code: string,
  keep: (place: OpenToInput, status: OpenTo) => boolean = (_, status) => status === 'open'
): Promise<Prisma.JobWhereInput> {
  return placesToWhere(await getPlaces(), keep, code);
}
