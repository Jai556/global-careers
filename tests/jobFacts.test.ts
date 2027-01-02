import { filterAndRankCandidateJobs } from '@/lib/resume/analyzeResume';
import { describe, expect, it } from 'vitest';
import { enrichNormalizedJob, stripHtml } from '@/lib/ingestion/enrichJob';
import { greenhousePay, listedPayRanges, payFromText } from '@/lib/ingestion/listedPay';
import { companyName, experienceLabel, isSoftwareTitle, isTestListing, jobTypeLabel, readExperience } from '@/lib/jobFacts';
import { fresherWhere, getFresherView, jobSearchWhere, SEO_ROLE_LANDINGS, withoutRepeats } from '@/lib/jobSearch';
import { approvedSkills, findSkills, jobSkills } from '@/lib/skills';
import type { NormalizedJob } from '@/lib/sources/types';

describe('pay', () => {
  it('shows every zone of gre_8522670 with its label', () => {
    const pay = greenhousePay([
      { min_cents: 18900000, max_cents: 25560000, currency_type: 'USD', title: 'US Zone 2' },
      { min_cents: 16800000, max_cents: 22720000, currency_type: 'USD', title: 'US Zone 3' }
    ], 'US');
    expect(pay).toMatchObject({ salaryDisclosed: true, salaryMin: 168000, salaryMax: 255600, salaryCurrency: 'USD', salaryPeriod: 'annual' });
    expect(listedPayRanges(pay?.salaryTextOriginal)).toEqual(['US Zone 2: $189,000 – $255,600', 'US Zone 3: $168,000 – $227,200']);
  });

  it('reads a range that the text calls pay', () => {
    expect(payFromText('The expected base pay range for this position in the New York City area is $72,000 - $90,000, not inclusive of equity.', 'US'))
      .toMatchObject({ salaryMin: 72000, salaryMax: 90000, salaryCurrency: 'USD', salaryPeriod: 'annual' });
    expect(payFromText('For Netherlands based hires: Estimated annual salary is between €112,000 - €154,000.', 'NL')?.salaryTextOriginal)
      .toBe('Netherlands: €112,000 – €154,000');
  });

  it.each([
    ['We grew revenue from $10,000 - $20,000 last year.', 'US'],
    ['You will close deals of $50,000 - $100,000. Salary depends on experience.', 'US'],
    ['The salary range is $90,000 - $120,000.', null],
    ['Competitive salary and equity.', 'US'],
    ['The salary range is $20 - $30.', 'US']
  ])('never guesses: %s', (text, country) => {
    expect(payFromText(text, country)).toBeNull();
  });

  it('does not mix currencies in the headline', () => {
    expect(greenhousePay([
      { min_cents: 10000000, max_cents: 12000000, currency_type: 'USD', title: 'US Pay Range' },
      { min_cents: 9000000, max_cents: 11000000, currency_type: 'CAD', title: 'Canada Pay Range' }
    ], 'CA')).toMatchObject({ salaryMin: 90000, salaryMax: 110000, salaryCurrency: 'CAD' });
  });
});

describe('skills', () => {
  it.each([
    'Experience with Golang', 'Python, Go, or Java', 'production systems in Go.', 'software engineering skills (Go);', 'Senior Go Developer', 'proficient with Python or Go',
    '(Go and Typescript required)', 'Backend experience (Go preferred)', 'across our Go backend'
  ])('finds the Go language: %s', text => expect(findSkills('', text)).toContain('Go'));

  it.each([
    'Go-to-market strategy', 'Python, Go-to-market', 'Before we go further', 'Own the go live date', 'Grow As You Go.', 'Go above and beyond', 'Pay-As-You-Go, commissions', 'willing to go to clients'
  ])('ignores the word go: %s', text => expect(findSkills('', text)).not.toContain('Go'));

  it.each([
    ['React', 'React quickly to change'], ['Rust', 'remove rust from metal'], ['Swift', 'a swift response'],
    ['Spark', 'spark joy'], ['Express', 'express your ideas'], ['Ruby', 'Ruby Tuesday'], ['Java', 'JavaScript']
  ])('does not take %s from "%s"', (skill, text) => expect(findSkills('', text)).not.toContain(skill));

  it('keeps only approved tags, and needs proof for everyday words', () => {
    expect(approvedSkills(['it-jobs', 'Sales', 'python', 'unknown', 'Python', 'k8s'])).toEqual(['Python', 'Kubernetes']);
    expect(jobSkills(['go', 'aws'], 'Account Executive', 'We go further.')).toEqual(['AWS']);
  });
});

describe('experience', () => {
  it.each([
    ['Engineer', '2-5 yrs experience', '2-5 years'],
    ['Engineer', '5+ years of experience', '5+ years'],
    ['Engineer', '5 + years of professional software development experience', '5+ years'],
    ['Engineer', 'At least five years of backend experience', '5+ years'],
    ['Engineer', '• 15+ years in a data engineering role\n• 3+ years of experience with SQL', '15+ years'],
    ['Engineer (3-5 years)', '', '3-5 years'],
    ['Engineer', 'For over 20 years of experience we have served customers', 'Experience Required'],
    ['Engineer', 'You have recent experience in the past three years selling software', 'Experience Required'],
    ['Engineer', '5 years of experience is a plus', 'Experience Required'],
    ['Junior Engineer', '5+ years of experience', 'Experience Required'],
    ['Senior Engineer', '', 'Senior level'],
    ['Engineer', 'Nothing here', 'Experience Required']
  ])('%s + "%s" is %s', (title, text, expected) => expect(readExperience(title, text)).toBe(expected));

  it('is not stated when the feed and the title disagree', () => {
    expect(readExperience('Senior Engineer', '', 'entry')).toBe('Experience Required');
    expect(experienceLabel('Experience Required')).toBe('Not stated');
    expect(experienceLabel('5+ years (Senior)')).toBe('Not stated');
  });
});

describe('job type, company and software roles', () => {
  it.each([
    ['full-time', 'Full time'], ['FullTime', 'Full time'], ['Vollzeit', 'Full time'], ['festanstellung, unbefristet', 'Full time'],
    ['Teilzeit', 'Part time'], ['permanent part_time', 'Part time'], ['befristet', 'Contract'], ['Contract', 'Contract'], ['Praktikum', 'Internship'],
    ['Intern', 'Internship'], ['Full-time or part-time', 'Not stated'], ['', 'Not stated']
  ])('%s is %s', (raw, label) => expect(jobTypeLabel(raw)).toBe(label));

  it('does not show a job title or a date as the company', () => {
    expect(companyName('Signal Processing Engineer (RF Processing & Analytics)')).toBe('Company not stated');
    expect(companyName('10 Oct')).toBe('Company not stated');
    expect(companyName('Ingenieur Consulting Engineer GmbH')).toBe('Ingenieur Consulting Engineer GmbH');
    expect(companyName('Airbnb')).toBe('Airbnb');
  });

  it('keeps software roles and drops the rest', () => {
    for (const title of ['Senior Software Engineer', 'Full-Stack Developer', 'Site Reliability Engineer', 'Data Scientist', 'Platform Engineer']) expect(isSoftwareTitle(title)).toBe(true);
    for (const title of ['Account Executive', 'Sales Engineer', 'Mechanical Engineer', 'Recruiter', 'Product Manager', 'Area Collection Manager (Frontend)', 'Technical Sourcer | Engineering']) expect(isSoftwareTitle(title)).toBe(false);
  });

  it('limits every software role page to software jobs', () => {
    for (const role of SEO_ROLE_LANDINGS) expect(JSON.stringify(jobSearchWhere(role.filterParams))).toContain('software engineer');
  });
});

describe('test listings and repeats', () => {
  it('skips test listings but keeps real testing jobs', () => {
    for (const title of ['SJ_TEST_BUG_BASH_LEVER', 'Kritika Bug Bash Job 2', 'sgupta13_test_job', 'TEst', 'Dummy job']) expect(isTestListing(title)).toBe(true);
    for (const title of ['Software Test Engineer', 'Test Automation Lead', 'Engineer in Test (SDET)', 'Test Infrastructure']) expect(isTestListing(title)).toBe(false);
  });

  it('shows a repeated opening once, and keeps the same role in another place', () => {
    const base = { job_title: 'Software Engineer', company_name: 'Acme', country: 'India', remote_status: 'onsite', application_url: 'https://a.test', skills: ['it-jobs', 'Python'], job_description: 'Python work', experience_required: '', job_type: 'full-time' };
    const jobs = [['1', 'Pune'], ['2', 'pune '], ['3', 'Delhi']].map(([job_id, location]) => ({ ...base, job_id, location }));
    const { matchedJobs } = filterAndRankCandidateJobs(jobs as never, {
      resumeText: 'Python developer', matchingMode: 'resume_only',
      preferences: { targetRoles: ['Software Engineer'], preferredCities: [], workModes: [], experienceLevel: 'entry', minSalary: null, minStipend: null, visaOnly: false }
    });
    expect(matchedJobs.map(job => job.job_id)).toEqual(['1', '3']);
    expect(JSON.stringify(matchedJobs)).not.toContain('it-jobs');
  });
});

describe('French "stage"', () => {
  it('is an internship, but "early stage" is not', () => {
    for (const title of ['Stage - Data Analyst', 'Offre de stage développeur', 'Développeur web (Stage 6 mois)', 'stage']) expect(jobTypeLabel(title)).toBe('Internship');
    for (const title of ['Account Executive, Early Stage - UK&I', 'Early-Stage Account Executive', 'Partner, Growth Stage', 'Stage Manager']) expect(jobTypeLabel(title)).toBe('Not stated');
  });
});

describe('/freshers', () => {
  it('always asks for open jobs in the chosen place', () => {
    for (const view of ['all', 'india', 'remote', 'interns'] as const) expect(fresherWhere(view).is_expired).toBe(false);
    const place = (view: 'all' | 'india' | 'remote') => (fresherWhere(view).AND as object[])[0];
    expect(place('india')).toEqual({ country: 'India' });
    expect(place('remote')).toEqual({ remote_status: 'remote' });
    expect(place('all')).toEqual({ OR: [{ country: 'India' }, { remote_status: 'remote' }] });
  });

  it('never matches a range by the last digit, like 10-12 years', () => {
    expect(JSON.stringify(fresherWhere('all'))).not.toContain('"contains":"0-"');
  });

  it('falls back to all jobs for an unknown choice', () => {
    expect(getFresherView('india')).toBe('india');
    for (const value of [undefined, 'x', 'toString', ['india']]) expect(getFresherView(value)).toBe('all');
  });

  it('keeps the first of repeated openings', () => {
    const job = { job_title: 'Intern', company_name: 'Acme', location: 'Pune' };
    expect(withoutRepeats([{ ...job, id: 1 }, { ...job, location: ' pune', id: 2 }, { ...job, location: null, id: 3 }]).map(j => j.id)).toEqual([1, 3]);
  });
});

describe('description', () => {
  const job = { jobTitle: 'Engineer', companyName: 'Acme', skills: [], jobType: '', countryCode: 'US' } as unknown as NormalizedJob;

  it('keeps headings and bullets, drops unsafe HTML and does not split words', () => {
    const html = '<h2>About</h2><p>M<strong>easur</strong>e twice</p><script>alert(1)</script><ul><li>One</li><li>Two</li></ul>';
    const { jobDescription } = enrichNormalizedJob({ ...job, jobDescription: html });
    expect(jobDescription).toMatch(/## About\n+.*[Mm].*\n+• One\n+• Two/);
    expect(jobDescription).not.toMatch(/alert|<|M easur/);
    expect(stripHtml(html)).toContain('Measure twice');
  });

  it('finds pay and experience that sit after the saved part', () => {
    const late = enrichNormalizedJob({ ...job, jobDescription: 'Plain words. '.repeat(600) + 'The salary range is $100,000 - $150,000. 4+ years of experience.' });
    expect(late).toMatchObject({ salaryMin: 100000, salaryMax: 150000, experienceRequired: '4+ years' });
    expect(late.jobDescription.length).toBeLessThanOrEqual(6000);
    expect(enrichNormalizedJob(late)).toEqual(late);
  });
});
