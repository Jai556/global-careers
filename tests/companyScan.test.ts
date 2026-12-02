import { describe, it, expect } from 'vitest';
import { detectAtsFromUrl, isLoginGatedPortalUrl } from '@/lib/security/urlValidator';
import {
  normalizeGreenhouseApplyUrl,
  normalizeLeverApplyUrl,
  normalizeAshbyApplyUrl,
  discoverEmbeddedAtsUrlFromHtml,
  fetchAtsBoardJobs
} from '@/lib/companyScanner';

describe('Company portal classification and multi-ATS scanner', () => {
  it('flags login-gated enterprise portals cleanly for Manual Only handling', () => {
    expect(isLoginGatedPortalUrl('https://www.google.com/about/careers/applications/')).toBe(true);
    expect(isLoginGatedPortalUrl('https://company.wd5.myworkdayjobs.com/External')).toBe(true);
    expect(isLoginGatedPortalUrl('https://amazon.jobs/en/')).toBe(true);

    expect(isLoginGatedPortalUrl('https://boards.greenhouse.io/stripe')).toBe(false);
    expect(isLoginGatedPortalUrl('https://paytm.com/careers/')).toBe(false);
    expect(detectAtsFromUrl('https://company.wd5.myworkdayjobs.com/External')).toBe('workday');
  });

  it('normalizes Greenhouse, Lever, and Ashby job URLs directly to form endpoints', () => {
    expect(
      normalizeGreenhouseApplyUrl(
        'stripe',
        { id: 8231439, absolute_url: 'https://stripe.com/jobs/search?gh_jid=8231439' },
        'https://boards.greenhouse.io/stripe'
      )
    ).toBe('https://job-boards.greenhouse.io/embed/job_app?for=stripe&token=8231439');

    expect(
      normalizeLeverApplyUrl(
        { hostedUrl: 'https://jobs.lever.co/paytm/1234-5678' },
        'https://jobs.lever.co/paytm'
      )
    ).toBe('https://jobs.lever.co/paytm/1234-5678/apply');

    expect(
      normalizeAshbyApplyUrl(
        { jobUrl: 'https://jobs.ashbyhq.com/linear/abcd-efgh' },
        'https://jobs.ashbyhq.com/linear'
      )
    ).toBe('https://jobs.ashbyhq.com/linear/abcd-efgh/application');
  });

  it('discovers embedded Lever board from custom site HTML and fetches roles', async () => {
    const html = `<html><body><a href="https://jobs.lever.co/paytm">View Open Roles</a></body></html>`;
    const embedded = discoverEmbeddedAtsUrlFromHtml(html, 'https://paytm.com/careers/');
    expect(embedded).toBe('https://jobs.lever.co/paytm');

    const fakeFetch: typeof fetch = (async (url: any) => {
      expect(String(url)).toBe('https://api.lever.co/v0/postings/paytm?mode=json');
      return new Response(
        JSON.stringify([
          {
            text: 'Senior Backend Engineer',
            hostedUrl: 'https://jobs.lever.co/paytm/aaaaaaaa-bbbb-cccc-dddd-eeeeeeeeeeee',
            categories: { location: 'Noida, India' }
          }
        ]),
        { status: 200, headers: { 'Content-Type': 'application/json' } }
      );
    }) as typeof fetch;

    const jobs = await fetchAtsBoardJobs(embedded!, detectAtsFromUrl(embedded!), fakeFetch);
    expect(jobs.length).toBe(1);
    expect(jobs[0].url).toBe('https://jobs.lever.co/paytm/aaaaaaaa-bbbb-cccc-dddd-eeeeeeeeeeee/apply');
  });
});
