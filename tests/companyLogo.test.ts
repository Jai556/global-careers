import { describe, it, expect, afterEach } from 'vitest';
import {
  extractCompanyDomain,
  buildCompanyLogoUrl,
  getCompanyMonogram,
  inferCompanyWebsiteFromNameOrUrl
} from '@/lib/companyLogo';

describe('FIX 1: CompanyLogo helpers (Logo.dev + Monogram Fallback)', () => {
  const originalToken = process.env.NEXT_PUBLIC_LOGO_DEV_TOKEN;

  afterEach(() => {
    if (originalToken === undefined) {
      delete process.env.NEXT_PUBLIC_LOGO_DEV_TOKEN;
    } else {
      process.env.NEXT_PUBLIC_LOGO_DEV_TOKEN = originalToken;
    }
  });

  it('extracts root domain from companyWebsite and skips generic ATS hosts', () => {
    expect(extractCompanyDomain('https://www.stripe.com/jobs', null)).toBe('stripe.com');
    expect(extractCompanyDomain(null, 'https://boards.greenhouse.io/figma/jobs/123')).toBeNull();
    expect(extractCompanyDomain(null, 'https://jobs.lever.co/openai/abc')).toBeNull();
    expect(extractCompanyDomain('https://vercel.com', 'https://boards.greenhouse.io/vercel/jobs/1')).toBe('vercel.com');
  });

  it('never treats a job aggregator as the employer, on any country domain', () => {
    for (const host of ['www.arbeitnow.nl', 'www.arbeitnow.co.uk', 'www.adzuna.com.au', 'www.adzuna.sg', 'app.careerpuck.com']) {
      expect(extractCompanyDomain(null, `https://${host}/jobs/1`)).toBeNull();
    }
    expect(extractCompanyDomain(null, 'https://www.mongodb.com/careers/job/1')).toBe('mongodb.com');
  });

  it('builds Logo.dev URL only when token and valid domain are present', () => {
    delete process.env.NEXT_PUBLIC_LOGO_DEV_TOKEN;
    expect(buildCompanyLogoUrl('https://stripe.com', null)).toBeNull();

    process.env.NEXT_PUBLIC_LOGO_DEV_TOKEN = 'pk_test_demo\n';
    expect(buildCompanyLogoUrl('https://www.figma.com', null, 64)).toBe(
      'https://img.logo.dev/figma.com?token=pk_test_demo&size=64'
    );
    expect(buildCompanyLogoUrl(null, 'https://boards.greenhouse.io/figma/jobs/1', 64)).toBeNull();
  });

  it('infers target company domains from saved company names or ATS URLs', () => {
    expect(inferCompanyWebsiteFromNameOrUrl('Stripe', 'https://boards.greenhouse.io/stripe')).toBe('stripe.com');
    expect(inferCompanyWebsiteFromNameOrUrl('Scale AI', 'https://job-boards.greenhouse.io/scaleai')).toBe('scale.com');
    expect(inferCompanyWebsiteFromNameOrUrl('Custom Corp', 'https://careers.customcorp.io/jobs')).toBe('careers.customcorp.io');
    expect(inferCompanyWebsiteFromNameOrUrl('Unknown XYZ', 'https://boards.greenhouse.io/unknownxyz')).toBeNull();
  });

  it('generates deterministic monogram initials and color', () => {
    const stripe = getCompanyMonogram('Stripe Inc');
    expect(stripe.initials).toBe('SI');
    expect(stripe.backgroundColor).toMatch(/^#[0-9a-f]{6}$/i);

    const stripeRepeat = getCompanyMonogram('Stripe Inc');
    expect(stripeRepeat).toEqual(stripe);

    const figma = getCompanyMonogram('Figma');
    expect(figma.initials).toBe('FI');
  });
});
