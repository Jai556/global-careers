import { describe, expect, it } from 'vitest';
import { countriesNamed, openTo, openToLabel, openToWithNote } from '@/lib/openTo';
import { placesToWhere } from '@/lib/openToServer';

const job = (location: string, country_code: string, remote_status = 'remote', country = '') => ({ location, country_code, remote_status, country });

describe('open to your country', () => {
  it.each([
    ['Bengaluru, Karnataka', 'IN', 'on-site', 'IN', 'open'],
    ['Remote - India', 'IN', 'remote', 'IN', 'open'],
    ['Remote, Global', 'GLOBAL', 'remote', 'KE', 'open'],
    ['Remote, APAC', 'REGIONAL', 'remote', 'IN', 'open'],
    ['Remote, EMEA', 'REGIONAL', 'remote', 'NG', 'open'],
    ['Remote - Mexico', 'UNSPEC', 'remote', 'MX', 'open'],
    ['Nashville, TN', 'UN', 'on-site', 'US', 'open'],
    ['Remote - US: Select locations', 'UNSPEC', 'remote', 'IN', 'closed'],
    ['Remote, EMEA', 'REGIONAL', 'remote', 'US', 'closed'],
    ['U.S. Anywhere', 'GLOBAL', 'remote', 'IN', 'closed'],
    // Nothing here says who can apply, so the site must not guess.
    ['San Francisco, CA', 'US', 'on-site', 'IN', 'unknown'],
    ['Remote', 'UNSPEC', 'remote', 'IN', 'unknown'],
    ['New York, NY (HQ)', 'US', 'remote', 'IN', 'unknown'],
    ['Worldwide', 'US', 'remote', 'IN', 'unknown']
  ])('%s (%s, %s) for %s is %s', (location, code, remote, viewer, expected) => {
    expect(openTo(job(location, code, remote), viewer)).toBe(expected);
  });

  it('does not mistake one place for another', () => {
    const named = (text: string) => [...countriesNamed(text)];
    expect(named('Indianapolis, Indiana')).toEqual(['US']);
    expect(named('New Jersey')).toEqual(['US']);
    expect(named('Albuquerque, New Mexico')).toEqual(['US']);
    expect(named('Papua New Guinea')).toEqual(['PG']);
    expect(named('Romania')).toEqual(['RO']);
    expect(named('Nigeria')).toEqual(['NG']);
  });

  it('uses the "who can apply" sentence on the job page', () => {
    const dublin = job('Dublin', 'IE', 'on-site');
    expect(openToWithNote(dublin, 'IN', 'Must be authorized to work in Ireland.').status).toBe('closed');
    expect(openToWithNote(dublin, 'IE', 'Must be authorized to work in Ireland.').status).toBe('open');
    expect(openToWithNote(job('London, UK', 'GB', 'on-site'), 'IN', 'We are unable to sponsor visas for this role.').status).toBe('closed');
    expect(openToWithNote(job('New York', 'US', 'on-site'), 'IN', 'Based in or willing to relocate to the United States.').status).toBe('unknown');
    expect(openToWithNote(dublin, 'IN', null).status).toBe('unknown');
  });

  it('labels every answer', () => {
    expect(openToLabel('open', 'IN')).toBe('Open to India');
    expect(openToLabel('closed', 'US')).toBe('Not open to the United States');
    expect(openToLabel('unknown', 'BR')).toBe('Open to Brazil: not stated');
  });

  it('filters with the same rule that labels the cards', () => {
    const places = [job('Remote - India', 'IN'), job('Remote, India', 'IN'), job('Remote - US', 'UNSPEC'), job('Remote, Global', 'GLOBAL')];
    expect(placesToWhere(places, (_, status) => status === 'open', 'IN')).toEqual({
      OR: [
        { country: '', country_code: 'IN', remote_status: 'remote', location: { in: ['Remote - India', 'Remote, India'] } },
        { country: '', country_code: 'GLOBAL', remote_status: 'remote', location: { in: ['Remote, Global'] } }
      ]
    });
    // No matching place must find no jobs, not every job.
    expect(placesToWhere([], () => true, 'IN')).toEqual({ job_id: { in: [] } });
  });
});
