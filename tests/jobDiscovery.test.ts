import { describe, expect, it } from 'vitest';
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import {
  ashbyCompensation,
  formatDisclosedCompensation,
  formatInrPay,
  leverCompensation,
  payMeetsThreshold
} from '@/lib/compensation';
import { stripHtml } from '@/lib/ingestion/enrichJob';
import { doesJobMatchUserPreferences, type MatchableJob } from '@/lib/alerts/jobMatcher';
import { fetchAtsBoardJobs } from '@/lib/companyScanner';
import {
  buildActiveFilterChips,
  getResultsPage,
  jobSearchWhere
} from '@/lib/jobSearch';
import {
  countryCodeToDisplayCurrency,
  convertInrToTargetCurrency,
  getSalaryFilterTiers
} from '@/lib/currency';
import { inferMappedLocation, inferRemoteStatus } from '@/lib/sources/locationMapper';
import {
  assessJobLocationTrust,
  findEligibilityNote,
  formatDisplayLocation,
  formatLocationAndWorkMode,
  formatUtcShortDate,
  structureJobDescription
} from '@/lib/jobDisplay';
import { evaluateJobSuitability, filterAndRankCandidateJobs } from '@/lib/resume/analyzeResume';
import ResumeRecommendationsPanel from '@/components/AutoApplier/ResumeRecommendationsPanel';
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
      experienceLevel: 'entry', minSalary: 1_500_000, alertsEnabled: true };
    expect(doesJobMatchUserPreferences(intern, preferences).matches).toBe(false);
    expect(doesJobMatchUserPreferences(intern, { ...preferences, minStipend: 25_000 }).matches).toBe(true);
    expect(doesJobMatchUserPreferences(intern, { ...preferences, minStipend: 30_000 }).matches).toBe(false);
    expect(doesJobMatchUserPreferences(annual, preferences).matches).toBe(true);
    expect(doesJobMatchUserPreferences(annual, { ...preferences, alertsEnabled: false })).toEqual({ matches: false, reason: 'alerts_disabled' });
    expect(doesJobMatchUserPreferences(annual, { ...preferences, alertsEnabled: undefined })).toEqual({ matches: false, reason: 'alerts_disabled' });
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

  it('matches graduate year ranges at a word start, so "0 years" never finds "10 years"', () => {
    const where = JSON.stringify(jobSearchWhere({ experience: 'graduate' }));
    expect(where).toContain('"startsWith":"0 years"');
    expect(where).not.toContain('"contains":"0 years"');
  });

  it('notes who may apply in full sentences, and ignores where an office happens to be', () => {
    const ignored = [
      'This role is based in our Gurgaon office, and can work in a hybrid fashion and will report to the Senior Engineering Manager also based in our Gurgaon office.',
      'Our office is located in the Aerospace Innovation Hub on the TU Delft campus.',
      'Comprehensive benefits for candidates based in Germany: health cover and a pension.',
      'Location: Tokyo, Japan',
      'We can sponsor your visa.',
      'No visa required for this trip.',
      'We offer work permit support and relocation help.',
      'You will build executive sponsorship across national accounts.',
      'We hire regardless of age, gender, citizenship or residence.'
    ];
    for (const text of ignored) expect(findEligibilityNote(`<p>${text}</p>`)).toBeNull();

    const kept = [
      'Candidates must be based in the European Union.',
      'This role is based in the UK and requires an existing right to work in the UK.',
      'We do not sponsor visas.',
      'A UK work permit.',
      'EU citizenship or a valid work permit for the Netherlands.',
      'This position is restricted to US citizens or lawful permanent residents due to legal requirements.',
      'Eligibility for a German security clearance.',
      'Based in Hamburg or willing to relocate to Hamburg.',
      'Visa sponsorship is not available.',
      'All Applicants must have the right to work in the UK without visa sponsorship.',
      'For this role, we can only hire candidates based in Germany, the UK, Poland, or Austria.'
    ];
    for (const text of kept) expect(findEligibilityNote(`<p>We build maps.</p><p>${text} Join us.</p>`)).toBe(text);

    // Some feeds run list items together without punctuation.
    expect(findEligibilityNote('You will need a bachelor or master degree with great results A UK work permit What we offer A yearly bonus'))
      .toBe('A UK work permit');

    const deep = findEligibilityNote(`We ${'build robots and '.repeat(30)} obtain and maintain a Government Security Clearance.`);
    expect(deep).toBe('…obtain and maintain a Government Security Clearance.');

    const long = findEligibilityNote(`You must be based in Spain ${'and enjoy travel '.repeat(40)}`);
    expect(long?.length).toBeLessThanOrEqual(261);
    expect(long).toMatch(/(?:and|enjoy|travel)…$/);

    const worldwide = assessJobLocationTrust({
      country: 'Worldwide', location: 'Remote', remote_status: 'remote', job_description: 'Location: Berlin'
    });
    expect(worldwide.isWorldwideClaimedButRestricted).toBe(true);
    expect(worldwide.eligibilityNote).toContain('Berlin');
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

  it('prevents false Worldwide labels when descriptions restrict location and deduplicates places', () => {
    const makersiteDescription =
      '<p>Location: EU (Remote)</p><p>Successful applicants are required to be based in Berlin, Munich, Stuttgart, London, or Porto.</p>';
    const mapped = inferMappedLocation('Remote job', 'Worldwide', makersiteDescription);
    expect(mapped.country).not.toBe('Worldwide');
    expect(mapped.countryCode).toBe('REGIONAL');
    expect(mapped.city).toContain('Berlin');
    expect(mapped.eligibilityRestriction).toContain('Berlin');

    const genericRemote = inferMappedLocation('Remote', 'Worldwide', 'General engineering role without country claim.');
    expect(genericRemote.country).toBe('Remote (Region unspecified)');

    const explicitUsa = inferMappedLocation('Remote - USA');
    expect(explicitUsa.country).toBe('United States');

    const assessment = assessJobLocationTrust({
      city: 'Remote',
      country: 'Worldwide',
      location: 'Remote job',
      remote_status: 'remote',
      job_description: makersiteDescription
    });
    expect(assessment.isWorldwideClaimedButRestricted).toBe(true);
    expect(assessment.trustBadge).toContain('restricted');
    expect(assessment.eligibilityNote).toContain('Porto');

    expect(
      formatDisplayLocation({
        city: 'London, United Kingdom',
        country: 'United Kingdom',
        location: 'London, United Kingdom'
      })
    ).toBe('London, United Kingdom');

    expect(formatUtcShortDate('2026-12-20T23:30:00.000Z')).toBe('20 Dec 2026');

    const sections = structureJobDescription(
      '&lt;p&gt;We build sustainability software.&lt;/p&gt;The role: &lt;ul&gt;&lt;li&gt;Build Python microservices&lt;/li&gt;&lt;li&gt;Review APIs&lt;/li&gt;&lt;/ul&gt;'
    );
    expect(sections.some(s => /role/i.test(s.heading || ''))).toBe(true);
    expect(sections.flatMap(s => s.bullets)).toContain('Build Python microservices');
  });

  it('prevents Remote (on-site) contradictions and rejects UK senior ML roles for Indian Intern profiles', () => {
    // Arbeitnow-style raw metadata: location says "United Kingdom - Remote"
    expect(inferRemoteStatus('United Kingdom - Remote', 'Full Time', false)).toBe('remote');

    const hopperLegacyRow = {
      job_id: 'arb_hopper_ml',
      job_title: 'Senior Machine Learning Engineer, Pricing & Customization',
      company_name: 'Hopper',
      company_website: null,
      company_logo_url: null,
      country: 'United Kingdom',
      city: 'United Kingdom - Remote',
      location: 'United Kingdom - Remote',
      locationTextOriginal: 'United Kingdom - Remote',
      remote_status: 'on-site',
      experience_required: '7+ years',
      job_type: 'Full Time',
      skills: ['Python', 'SQL', 'Machine Learning'],
      application_url: 'https://www.arbeitnow.com/jobs/companies/hopper/senior-ml',
      job_description: 'Looking for a Senior Machine Learning Engineer with 7+ years experience in Python, SQL, and Machine Learning.'
    };

    const modeSummary = formatLocationAndWorkMode(hopperLegacyRow);
    expect(modeSummary.workModeLabel).toContain('verify on source');
    expect(modeSummary.workModeLabel).not.toContain('(on-site)');
    expect(modeSummary.conflictNote).toBeTruthy();

    const internPrefs = {
      targetRoles: ['AI / ML Engineer', 'Backend Developer'],
      preferredCities: ['Bengaluru', 'Hyderabad'],
      workModes: ['remote', 'hybrid'],
      experienceLevel: 'intern'
    };
    const mlResume = 'B.Tech 2027 student seeking Software Internship. Skills: Python, SQL, Machine Learning, FastAPI.';

    const strictEval = evaluateJobSuitability(hopperLegacyRow, {
      resumeText: mlResume,
      preferences: internPrefs,
      matchingMode: 'resume_and_preferences'
    });
    expect(strictEval.matchesStrictFilters).toBe(false);
    expect(strictEval.matchScore).toBeLessThanOrEqual(35);
    expect(strictEval.fitTier).toBe('Low Alignment');
    expect(strictEval.gaps.some(g => /Seniority mismatch/i.test(g))).toBe(true);
    expect(strictEval.gaps.some(g => /Outside selected locations/i.test(g))).toBe(true);
    expect(strictEval.workModeConflict).toBeTruthy();
    expect(strictEval.unknowns.some(u => /Remote.*on-site/i.test(u))).toBe(true);

    const strictBatch = filterAndRankCandidateJobs([hopperLegacyRow], {
      resumeText: mlResume,
      preferences: internPrefs,
      matchingMode: 'resume_and_preferences'
    });
    expect(strictBatch.matchedJobs).toHaveLength(0);
    expect(strictBatch.diagnostics.excludedByLocation).toBe(1);
    expect(strictBatch.diagnostics.excludedBySeniority).toBe(1);

    // Explicit broaden across location + seniority surfaces the card honestly capped & flagged
    const broadened = filterAndRankCandidateJobs([hopperLegacyRow], {
      resumeText: mlResume,
      preferences: internPrefs,
      matchingMode: 'resume_and_preferences',
      broaden: { ignoreLocation: true, ignoreSeniority: true, ignoreWorkMode: true }
    });
    expect(broadened.matchedJobs).toHaveLength(1);
    expect(broadened.matchedJobs[0].matchScore).toBeLessThanOrEqual(35);

    // UI Verification: ResumeRecommendationsPanel renders mode selector, review diff, empty state & conflict-free cards
    const noop = () => {};
    const htmlWithSuggestionAndCard = renderToStaticMarkup(
      React.createElement(ResumeRecommendationsPanel, {
        hasResumeText: true,
        analyzing: false,
        error: null,
        matchingMode: 'resume_and_preferences',
        onChangeMatchingMode: noop,
        activePreferences: internPrefs,
        broaden: { ignoreLocation: true, ignoreSeniority: true, ignoreWorkMode: true },
        onToggleBroaden: noop,
        onResetBroaden: noop,
        aiRecommendation: null,
        pendingSuggestion: {
          targetRoles: ['Full Stack Developer'],
          preferredCities: ['London'],
          workModes: ['remote', 'onsite'],
          experienceLevel: 'mid',
          detectedSkills: ['Python', 'SQL'],
          summary: 'Resume highlights Python & SQL.',
          suitabilityAdvice: 'Target internships in India.',
          usedLlm: false
        },
        suggestionSelection: { targetRoles: true, experienceLevel: true, preferredCities: true, workModes: true },
        onToggleSuggestionField: noop,
        onApplySelectedSuggestions: noop,
        onDismissSuggestions: noop,
        recommendedJobs: broadened.matchedJobs,
        diagnostics: strictBatch.diagnostics,
        onRefreshMatches: noop,
        onAnalyzeResumeSuggestions: noop,
        onTrackApply: noop,
        onSaveJob: noop
      })
    );
    expect(htmlWithSuggestionAndCard).toContain('My Choices Only');
    expect(htmlWithSuggestionAndCard).toContain('Resume Suggestions Ready for Review');
    expect(htmlWithSuggestionAndCard).toContain('Apply Selected Suggestions');
    expect(htmlWithSuggestionAndCard).toContain('Remote mentioned · On-site tag (verify on source)');
    expect(htmlWithSuggestionAndCard).not.toContain('Remote (on-site)');
    expect(htmlWithSuggestionAndCard).toContain('Matched Requirements');
    expect(htmlWithSuggestionAndCard).toContain('Gaps &amp; Restrictions');
    expect(htmlWithSuggestionAndCard).toContain('Unknowns / Verify');

    const htmlEmpty = renderToStaticMarkup(
      React.createElement(ResumeRecommendationsPanel, {
        hasResumeText: false,
        analyzing: false,
        error: null,
        matchingMode: 'preferences_only',
        onChangeMatchingMode: noop,
        activePreferences: internPrefs,
        broaden: {},
        onToggleBroaden: noop,
        onResetBroaden: noop,
        aiRecommendation: null,
        pendingSuggestion: null,
        suggestionSelection: { targetRoles: true, experienceLevel: true, preferredCities: true, workModes: true },
        onToggleSuggestionField: noop,
        onApplySelectedSuggestions: noop,
        onDismissSuggestions: noop,
        recommendedJobs: [],
        diagnostics: strictBatch.diagnostics,
        onRefreshMatches: noop,
        onAnalyzeResumeSuggestions: noop,
        onTrackApply: noop,
        onSaveJob: noop
      })
    );
    expect(htmlEmpty).toContain('No active openings match your current selections');
    expect(htmlEmpty).toContain('Broaden Search Across All Locations');
  });

  it('excludes null-pay rows on salaryDisclosed filter, flags implausible annual periods, and strips double-escaped HTML', () => {
    const disclosedWhere = jobSearchWhere({ salaryDisclosed: 'true' });
    expect(disclosedWhere.salary_disclosed).toBe(true);
    expect(JSON.stringify(disclosedWhere.AND)).toContain('"not":null');

    const bogusSgd = formatDisclosedCompensation({
      salary_disclosed: true,
      salary_min: 1020,
      salary_max: 1620,
      salary_currency: 'SGD',
      salary_inr_min: 65000,
      salary_inr_max: 105000,
      salary_period: 'annual'
    });
    expect(bogusSgd.periodUnverified).toBe(true);
    expect(bogusSgd.periodLabel).toBeNull();
    expect(bogusSgd.formattedInr).toBeNull();

    const validUsd = formatDisclosedCompensation({
      salary_disclosed: true,
      salary_min: 149600,
      salary_max: 149600,
      salary_currency: 'USD',
      salary_inr_min: 13791832,
      salary_inr_max: 13791832,
      salary_period: 'annual'
    });
    expect(validUsd.periodUnverified).toBe(false);
    expect(validUsd.periodLabel).toBe('year');
    expect(validUsd.formattedInr).toContain('1,37,91,832');

    const validHourlyEur = formatDisclosedCompensation({
      salary_disclosed: true,
      salary_min: 60,
      salary_max: 90,
      salary_currency: 'EUR',
      salary_inr_min: null,
      salary_inr_max: null,
      salary_period: 'hourly'
    });
    expect(validHourlyEur.periodUnverified).toBe(false);
    expect(validHourlyEur.periodLabel).toBe('hour');

    expect(stripHtml('&lt;p&gt;Build &lt;strong&gt;Python&lt;/strong&gt; APIs&lt;/p&gt;')).toBe('Build Python APIs');
  });

  it('auto-detects regional currencies, converts disclosed compensation cleanly, and formats filter tiers globally', () => {
    expect(countryCodeToDisplayCurrency('IN')).toBe('INR');
    expect(countryCodeToDisplayCurrency('SG')).toBe('SGD');
    expect(countryCodeToDisplayCurrency('US')).toBe('USD');
    expect(countryCodeToDisplayCurrency('DE')).toBe('EUR');
    expect(countryCodeToDisplayCurrency('GB')).toBe('GBP');
    expect(countryCodeToDisplayCurrency('BD')).toBe('USD');
    expect(countryCodeToDisplayCurrency(null)).toBe('USD');

    const eurJob = {
      salary_disclosed: true,
      salary_min: 66_000,
      salary_max: 66_000,
      salary_currency: 'EUR',
      salary_inr_min: 6_543_724,
      salary_inr_max: 6_543_724,
      salary_period: 'annual'
    };

    const forUsVisitor = formatDisclosedCompensation(eurJob, 'USD');
    expect(forUsVisitor.formattedSalary).toBe('€66,000');
    expect(forUsVisitor.formattedEquivalent).toBe('$77,441');
    expect(forUsVisitor.periodLabel).toBe('year');

    const forSgVisitor = formatDisclosedCompensation(eurJob, 'SGD');
    expect(forSgVisitor.formattedEquivalent).toContain('SGD');

    const forOriginalOnly = formatDisclosedCompensation(eurJob, 'ORIGINAL');
    expect(forOriginalOnly.formattedEquivalent).toBeNull();

    const sgdOwnJob = formatDisclosedCompensation(
      {
        salary_disclosed: true,
        salary_min: 8_000,
        salary_max: 10_000,
        salary_currency: 'SGD',
        salary_inr_min: 510_400,
        salary_inr_max: 638_000,
        salary_period: 'monthly'
      },
      'SGD'
    );
    expect(sgdOwnJob.formattedEquivalent).toBeNull();

    expect(convertInrToTargetCurrency(845_000, 'USD')).toBe(10_000);
    expect(convertInrToTargetCurrency(845_000, 'ORIGINAL')).toBeNull();

    const usdTiers = getSalaryFilterTiers('USD');
    expect(usdTiers.annual[0].label).toBe('$40k+');
    const chips = buildActiveFilterChips({ minSalary: usdTiers.annual[0].inrValue }, 'USD');
    expect(chips[0].valueLabel).toBe('$40k+ / yr');
  });
});
