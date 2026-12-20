import { describe, expect, it } from 'vitest';
import { ashbyCompensation, formatInrPay, leverCompensation, payMeetsThreshold } from '@/lib/compensation';
import { doesJobMatchUserPreferences, type MatchableJob } from '@/lib/alerts/jobMatcher';
import { fetchAtsBoardJobs } from '@/lib/companyScanner';
import { getResultsPage, jobSearchWhere } from '@/lib/jobSearch';
import { detectAtsFromUrl, isPrivateIp, parsePublicHttpUrl } from '@/lib/security/urlValidator';

const intern: MatchableJob = {
  job_id: 'internship', job_title: 'Backend Intern', company_name: 'Example',
  country: 'India', location: 'India', remote_status: 'remote',
  experience_required: 'Intern', job_type: 'internship', visa_sponsorship: false,
  salary_inr_max: 25_000, salary_period: 'monthly', salary_disclosed: true
};

describe('Job discovery release', () => {
  it('compares known periods and keeps stipend matching separate', () => {
    const annual = { ...intern, job_type: 'full-time', job_title: 'Backend Engineer',
      experience_required: 'Entry', salary_inr_max: 1_500_000, salary_period: 'annual' };
    expect(payMeetsThreshold(intern, 1_500_000, 'annual')).toBe(false);
    expect(payMeetsThreshold({ salary_inr_min: 125_000, salary_period: 'month' }, 1_500_000, 'annual')).toBe(true);
    expect(payMeetsThreshold({ ...annual, salary_period: 'hourly' }, 1_500_000, 'annual')).toBe(false);
    expect(payMeetsThreshold(annual, 25_000, 'monthly')).toBe(false);
    expect(formatInrPay(25_000, 'monthly')).toBe('₹25,000 / month');

    const preferences = { targetRoles: ['Backend'], preferredCities: [], workModes: ['remote'],
      experienceLevel: 'entry', minSalary: 1_500_000 };
    expect(doesJobMatchUserPreferences(intern, preferences).matches).toBe(false);
    expect(doesJobMatchUserPreferences(intern, { ...preferences, minStipend: 25_000 }).matches).toBe(true);
    expect(doesJobMatchUserPreferences(intern, { ...preferences, minStipend: 30_000 }).matches).toBe(false);
    expect(doesJobMatchUserPreferences(annual, preferences).matches).toBe(true);
  });

  it('retains structured employer compensation', () => {
    expect(leverCompensation({ min: 20_000, max: 25_000, currency: 'INR', interval: 'monthly' }))
      .toMatchObject({ salaryPeriod: 'monthly', salaryMax: 25_000 });
    expect(ashbyCompensation({ summaryComponents: [
      { compensationType: 'Bonus', currencyCode: 'USD', interval: '1 YEAR', maxValue: 20_000 },
      { compensationType: 'Salary', currencyCode: 'USD', interval: '1 YEAR', minValue: 81_000, maxValue: 87_000 }
    ] })).toMatchObject({ salaryPeriod: 'annual', salaryMin: 81_000, salaryMax: 87_000 });
    expect(leverCompensation({ min: 100, max: 50, currency: 'USD', interval: 'year' }).salaryDisclosed).toBe(false);
  });

  it('uses a bounded page argument and an annual query with period-aware thresholds', () => {
    expect(getResultsPage('-1')).toBe(1);
    expect(getResultsPage('2.5')).toBe(1);
    expect(getResultsPage('2')).toBe(2);
    expect(jobSearchWhere({ minSalary: '1500000' }).AND).toMatchObject([{ OR: [
      { salary_period: { in: ['annual', 'year', 'yearly'] }, OR: [{ salary_inr_max: { gte: 1_500_000 } }, {}] },
      { salary_period: { in: ['monthly', 'month'] }, OR: [{ salary_inr_max: { gte: 125_000 } }, {}] }
    ] }]);
    expect(jobSearchWhere({ minStipend: '25000' }).AND).toMatchObject([{}, {
      salary_period: { in: ['month', 'monthly'] }, OR: [{ salary_inr_max: { gte: 25_000 } }, {}]
    }]);
  });

  it('distinguishes an empty board snapshot from failed or malformed provider responses', async () => {
    const url = 'https://jobs.ashbyhq.com/example';
    await expect(fetchAtsBoardJobs(url, 'ashby', async () => Response.json({ jobs: [] }), { requireComplete: true })).resolves.toEqual([]);
    await expect(fetchAtsBoardJobs(url, 'ashby', async () => new Response(null, { status: 503 }), { requireComplete: true })).rejects.toThrow('complete listing snapshot');
    await expect(fetchAtsBoardJobs(url, 'ashby', async () => Response.json({}), { requireComplete: true })).rejects.toThrow('complete listing snapshot');
  });

  it('classifies URLs by hostname and screens non-public address ranges', () => {
    expect(detectAtsFromUrl('https://example.com/?source=lever.co')).toBe('custom');
    expect(detectAtsFromUrl('https://jobs.eu.lever.co/example')).toBe('lever');
    expect(parsePublicHttpUrl('https://example.com:8443')).toBeNull();
    expect(parsePublicHttpUrl('https://example.com/careers')).toBeInstanceOf(URL);
    expect(isPrivateIp('192.0.2.32')).toBe(true);
    expect(isPrivateIp('2001:db8::1')).toBe(true);
  });
});
