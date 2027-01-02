import type { ChatMessage, JobChatContext } from '@/lib/llmClient';
import type { S3Client } from '@aws-sdk/client-s3';
import crypto from 'crypto';
import { describe, it, expect, beforeAll, afterAll, vi } from 'vitest';
import { NextRequest } from 'next/server';
import { PDFDocument, StandardFonts } from 'pdf-lib';

const { mockAuth, mockGenerateReply } = vi.hoisted(() => ({
  mockAuth: vi.fn(),
  mockGenerateReply: vi.fn(async (_msgs: ChatMessage[], jobContext: JobChatContext) => ({
    content: jobContext?.candidateResume?.resumeText
      ? `Based on your resume (${jobContext.candidateResume.matchScore}% match), Full Stack / Backend roles fit best and you should apply.`
      : 'General role summary without resume.',
    provider: 'gemini' as const,
    model: 'gemini-3.5-flash-lite'
  }))
}));

vi.mock('@/auth', () => ({
  auth: () => mockAuth()
}));

vi.mock('@/lib/llmClient', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@/lib/llmClient')>();
  return {
    ...actual,
    generateJobChatReply: mockGenerateReply
  };
});

import { prisma } from '@/lib/prisma';
import { extractTextFromPDF, inferExperienceLevelFromText } from '@/lib/resume/parseResume';
import { handleUserResumeUpload } from '@/lib/resume/processResumeUpload';
import { analyzeResumeAndPreferences } from '@/lib/resume/analyzeResume';
import { POST as postRecommend } from '@/app/api/user/resume/recommend/route';
import { PUT as putPreferences } from '@/app/api/user/preferences/route';
import { GET as getProfile } from '@/app/api/user/profile/route';
import { POST as postChat } from '@/app/api/chat/route';

describe('Resume Upload Auto-Fill, Preferences Recommendation & AI Resume Chat', () => {
  const runId = crypto.randomUUID().slice(0, 8);
  const email = `test_resume_ai_${runId}@example.com`;
  const jobId = `job_resume_fit_${runId}`;
  let userId = '';

  beforeAll(async () => {
    const user = await prisma.user.create({
      data: { email, name: null }
    });
    userId = user.id;

    await prisma.job.create({
      data: {
        job_id: jobId,
        job_title: 'Senior Full Stack Engineer',
        company_name: 'AcmeCloud',
        company_website: 'acmecloud.example.com',
        country: 'India',
        country_code: 'IN',
        city: 'Bengaluru',
        location: 'Bengaluru, India',
        remote_status: 'remote',
        salary_disclosed: false,
        salary_currency: 'INR',
        salary_period: 'not_disclosed',
        exchange_rate_date: '2026-12-02',
        experience_required: '2-5 years',
        education_required: 'B.Tech',
        skills: ['React', 'Node.js', 'PostgreSQL', 'TypeScript'],
        job_type: 'full-time',
        job_description: 'Looking for a Full Stack Engineer skilled in React, TypeScript, Node.js, and PostgreSQL.',
        source_name: 'TestSource',
        application_url: `https://example.com/jobs/${jobId}`,
        posted_date: new Date(),
        last_checked: new Date(),
        language: 'en',
        visa_sponsorship: false,
        is_expired: false
      }
    });
  });

  afterAll(async () => {
    await prisma.job.deleteMany({ where: { job_id: jobId } });
    if (userId) {
      await prisma.userPreference.deleteMany({ where: { userId } });
      await prisma.user.deleteMany({ where: { id: userId } });
    }
    await prisma.$disconnect();
  });

  it('auto-fills full profile, phone, LinkedIn, experienceLevel, cities, targetRoles & active job matches on PDF upload', async () => {
    mockAuth.mockResolvedValue({ user: { id: userId, email } });

    const pdfDoc = await PDFDocument.create();
    const page = pdfDoc.addPage();
    const font = await pdfDoc.embedFont(StandardFonts.Helvetica);
    page.drawText(
      [
        'Rohan Verma',
        `${email}`,
        '+91 98765 43210',
        'Bengaluru, India',
        'linkedin.com/in/rohan-verma',
        'github.com/rohan-verma',
        '3 years experience as Full Stack Developer',
        'Skills: React TypeScript Next.js Node.js PostgreSQL Docker'
      ].join('\n'),
      { x: 50, y: 700, font, size: 12 }
    );
    const pdfBytes = Buffer.from(await pdfDoc.save());

    const mockR2 = { send: async () => ({}) };
    const form = new FormData();
    form.append('resume', new File([pdfBytes], 'rohan_cv.pdf', { type: 'application/pdf' }));

    const res = await handleUserResumeUpload(
      new NextRequest('http://localhost/api/user/resume', { method: 'POST', body: form }),
      { r2Client: mockR2 as Pick<S3Client, 'send'> }
    );
    expect(res.status).toBe(200);
    const json = await res.json();

    expect(json.data.name).toBe('Rohan Verma');
    expect(json.data.phone).toContain('98765');
    expect(json.data.linkedin).toContain('https://linkedin.com/in/rohan-verma');
    expect(json.data.github).toContain('https://github.com/rohan-verma');
    expect(json.preferences.experienceLevel).toBe('mid');
    expect(json.preferences.preferredCities).toContain('Bengaluru');
    expect(json.preferences.targetRoles).toContain('Full Stack Developer');
    expect(Array.isArray(json.matchedJobs)).toBe(true);
    expect(json.matchedJobs.some((j: { job_id: string }) => j.job_id === jobId)).toBe(true);

    const dbUser = await prisma.user.findUnique({
      where: { id: userId },
      include: { preferences: true }
    });
    expect(dbUser?.name).toBe('Rohan Verma');
    expect(dbUser?.github).toContain('https://github.com/rohan-verma');
    expect(dbUser?.tosAcceptedAt).not.toBeNull();
    expect(dbUser?.llmConsentGivenAt).not.toBeNull();
    expect(dbUser?.preferences?.experienceLevel).toBe('mid');
    expect(dbUser?.preferences?.targetRoles).toContain('Full Stack Developer');
  });

  it('analyzes diverse resumes with live Gemini AI to recommend accurate person-specific job roles', async () => {
    const mlRec = await analyzeResumeAndPreferences(
      'Ananya Sharma\nHyderabad, India\n3.5 years experience building LLM pipelines, PyTorch fine-tuning, Python, FastAPI, Airflow, Spark, PostgreSQL.',
      undefined,
      { allowLlm: true }
    );
    expect(mlRec.targetRoles.some(r => /machine learning|ai|llm|data/i.test(r))).toBe(true);
    expect(mlRec.experienceLevel).toBe('mid');
    if (process.env.GEMINI_API_KEY) {
      expect(mlRec.usedLlm).toBe(true);
    }

    const designRec = await analyzeResumeAndPreferences(
      'Karan Mehta\nMumbai, India\n2 years experience as UI/UX and Product Designer skilled in Figma, Wireframing, Design Systems, User Research, Prototyping.',
      undefined,
      { allowLlm: true }
    );
    expect(designRec.targetRoles.some(r => /design|ux|ui|product/i.test(r))).toBe(true);
    if (process.env.GEMINI_API_KEY) {
      expect(designRec.usedLlm).toBe(true);
    }
  });

  it('recommends suitable job preferences & openings via /api/user/resume/recommend and feeds consented resume into /api/chat', async () => {
    mockAuth.mockResolvedValue({ user: { id: userId, email } });

    const recRes = await postRecommend(
      new NextRequest('http://localhost/api/user/resume/recommend', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ grantLlmConsent: true, applyPreferences: true })
      })
    );
    expect(recRes.status).toBe(200);
    const recJson = await recRes.json();
    expect(recJson.recommendation.targetRoles.length).toBeGreaterThan(0);
    expect(recJson.matchedJobs.some((j: { job_id: string }) => j.job_id === jobId)).toBe(true);

    // Now /api/chat must include the candidate's resume + match score for Gemini suitability advice
    const chatRes = await postChat(
      new NextRequest('http://localhost/api/chat', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          jobId,
          messages: [{ role: 'user', content: 'Does my resume fit this job and should I apply?' }]
        })
      })
    );
    expect(chatRes.status).toBe(200);
    const chatJson = await chatRes.json();
    expect(chatJson.resumeMatch.hasResume).toBe(true);
    expect(chatJson.resumeMatch.llmConsentGranted).toBe(true);
    expect(chatJson.resumeMatch.matchScore).toBeGreaterThan(40);
    expect(chatJson.content).toContain('Based on your resume');
  });

  it('classifies graduate, intern, mid, and senior experience levels cleanly from resume text', () => {
    expect(inferExperienceLevelFromText('B.Tech Graduate Software Engineer, 2025 Fresher, skills in Java and SQL')).toBe('graduate');
    expect(inferExperienceLevelFromText('Undergraduate student pursuing B.Tech 2027 batch seeking Summer Internship')).toBe('intern');
    expect(inferExperienceLevelFromText('3 years experience building scalable React and Node.js services')).toBe('mid');
    expect(inferExperienceLevelFromText('7 years experience as Senior Staff Engineer')).toBe('senior');
  });

  it('installs DOMMatrix/ImageData/Path2D polyfills and extracts PDF text even without browser or canvas globals', async () => {
    const g = globalThis as Record<string, unknown>;
    const prevDOMMatrix = g.DOMMatrix;
    const prevImageData = g.ImageData;
    const prevPath2D = g.Path2D;

    delete g.DOMMatrix;
    delete g.ImageData;
    delete g.Path2D;

    try {
      const pdfDoc = await PDFDocument.create();
      const page = pdfDoc.addPage();
      const font = await pdfDoc.embedFont(StandardFonts.Helvetica);
      page.drawText('Praveen Kumar\nReact TypeScript Node.js', { x: 50, y: 700, font, size: 12 });
      const pdfBytes = Buffer.from(await pdfDoc.save());

      const extracted = await extractTextFromPDF(pdfBytes);
      expect(extracted).toContain('Praveen Kumar');
      expect(extracted).toContain('React TypeScript Node.js');
      expect(typeof g.DOMMatrix).toBe('function');
      expect(typeof g.ImageData).toBe('function');
      expect(typeof g.Path2D).toBe('function');
    } finally {
      if (prevDOMMatrix !== undefined) g.DOMMatrix = prevDOMMatrix;
      if (prevImageData !== undefined) g.ImageData = prevImageData;
      if (prevPath2D !== undefined) g.Path2D = prevPath2D;
    }
  });

  it('enforces strict locations/seniority, preserves manual preference edits on upload/re-analysis, supports preferences-only mode, and returns empty-state diagnostics', async () => {
    mockAuth.mockResolvedValue({ user: { id: userId, email } });

    const ukSeniorMlId = `job_uk_senior_ml_${runId}`;
    const blrInternId = `job_blr_intern_${runId}`;
    await prisma.job.createMany({
      data: [
        {
          job_id: ukSeniorMlId,
          job_title: 'Senior Machine Learning Engineer',
          company_name: 'HopperTest',
          company_website: 'hopper.example.com',
          country: 'United Kingdom',
          country_code: 'GB',
          city: 'United Kingdom - Remote',
          location: 'United Kingdom - Remote',
          locationTextOriginal: 'United Kingdom - Remote',
          remote_status: 'on-site',
          salary_disclosed: false,
          salary_currency: 'GBP',
          salary_period: 'not_disclosed',
          exchange_rate_date: '2026-12-22',
          experience_required: '7+ years',
          education_required: "Bachelor's Degree",
          skills: ['Python', 'SQL', 'Machine Learning', 'React', 'Node.js'],
          job_type: 'Full Time',
          job_description: 'Requires 7+ years Senior Machine Learning experience with Python, SQL, PyTorch.',
          source_name: 'Arbeitnow',
          application_url: `https://example.com/jobs/${ukSeniorMlId}`,
          posted_date: new Date(),
          last_checked: new Date(),
          language: 'en',
          visa_sponsorship: false,
          is_expired: false
        },
        {
          job_id: blrInternId,
          job_title: 'Software Engineering Intern (Backend)',
          company_name: 'IndiStack',
          company_website: 'indistack.example.in',
          country: 'India',
          country_code: 'IN',
          city: 'Bengaluru',
          location: 'Bengaluru, India',
          locationTextOriginal: 'Bengaluru, India',
          remote_status: 'hybrid',
          salary_disclosed: true,
          salary_min: 30000,
          salary_max: 40000,
          salary_currency: 'INR',
          salary_period: 'monthly',
          salary_inr_min: 30000,
          salary_inr_max: 40000,
          exchange_rate_date: '2026-12-22',
          experience_required: '0 years (Intern / Co-Op)',
          education_required: 'B.Tech',
          skills: ['Python', 'Node.js', 'PostgreSQL', 'SQL'],
          job_type: 'internship',
          job_description: 'Backend internship in Bengaluru working on Python and Node.js APIs.',
          source_name: 'Greenhouse',
          application_url: `https://example.com/jobs/${blrInternId}`,
          posted_date: new Date(),
          last_checked: new Date(),
          language: 'en',
          visa_sponsorship: false,
          is_expired: false
        }
      ]
    });

    try {
      // 1. User manually sets Intern/Co-Op + Indian cities + Backend/ML roles via /api/user/preferences
      const saveRes = await putPreferences(
        new NextRequest('http://localhost/api/user/preferences', {
          method: 'PUT',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            targetRoles: ['Backend Developer', 'AI / ML Engineer'],
            preferredCities: ['Bengaluru', 'Hyderabad'],
            workModes: ['hybrid', 'remote'],
            experienceLevel: 'intern'
          })
        })
      );
      expect(saveRes.status).toBe(200);

      // 2. Manual edits MUST persist in profile & survive PDF re-upload (3-yr mid resume must NOT overwrite Intern/Bengaluru choices!)
      const pdfDoc = await PDFDocument.create();
      const page = pdfDoc.addPage();
      const font = await pdfDoc.embedFont(StandardFonts.Helvetica);
      page.drawText(
        'Rohan Verma\n3 years experience as Full Stack Developer\nLondon, UK\nSkills: React TypeScript Node.js Python SQL Machine Learning',
        { x: 50, y: 700, font, size: 12 }
      );
      const pdfBytes = Buffer.from(await pdfDoc.save());
      const form = new FormData();
      form.append('resume', new File([pdfBytes], 'rohan_new.pdf', { type: 'application/pdf' }));
      const uploadRes = await handleUserResumeUpload(
        new NextRequest('http://localhost/api/user/resume', { method: 'POST', body: form }),
        { r2Client: { send: async () => ({}) } as Pick<S3Client, 'send'> }
      );
      expect(uploadRes.status).toBe(200);
      const uploadJson = await uploadRes.json();
      expect(uploadJson.preferencesPreserved).toBe(true);
      expect(uploadJson.preferences.experienceLevel).toBe('intern');
      expect(uploadJson.preferences.preferredCities).toEqual(['Bengaluru', 'Hyderabad']);
      expect(uploadJson.recommendation.experienceLevel).toBe('mid');

      // Verify persistence in GET /api/user/profile
      const profRes = await getProfile();
      const profJson = await profRes.json();
      expect(profJson.user.preferences.experienceLevel).toBe('intern');
      expect(profJson.user.preferences.preferredCities).toEqual(['Bengaluru', 'Hyderabad']);

      // 3. Re-analysis / recommend MUST search using current choices and NEVER serve UK Senior ML to Intern in India
      const strictRes = await postRecommend(
        new NextRequest('http://localhost/api/user/resume/recommend', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            matchingMode: 'resume_and_preferences',
            preferences: {
              targetRoles: ['Backend Developer', 'AI / ML Engineer'],
              preferredCities: ['Bengaluru', 'Hyderabad'],
              workModes: ['hybrid', 'remote'],
              experienceLevel: 'intern'
            }
          })
        })
      );
      expect(strictRes.status).toBe(200);
      const strictJson = await strictRes.json();
      expect(strictJson.hasUnappliedSuggestions).toBe(true);
      expect(strictJson.matchedJobs.some((j: { job_id: string }) => j.job_id === blrInternId)).toBe(true);
      expect(strictJson.matchedJobs.some((j: { job_id: string }) => j.job_id === ukSeniorMlId)).toBe(false);

      // 4. "My Choices Only" mode works independently without relying on resume text
      const prefsOnlyRes = await postRecommend(
        new NextRequest('http://localhost/api/user/resume/recommend', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            matchingMode: 'preferences_only',
            resumeText: '',
            preferences: {
              targetRoles: ['Backend Developer'],
              preferredCities: ['Bengaluru'],
              workModes: ['hybrid'],
              experienceLevel: 'intern'
            }
          })
        })
      );
      expect(prefsOnlyRes.status).toBe(200);
      const prefsOnlyJson = await prefsOnlyRes.json();
      expect(prefsOnlyJson.matchingMode).toBe('preferences_only');
      expect(prefsOnlyJson.matchedJobs.some((j: { job_id: string }) => j.job_id === blrInternId)).toBe(true);
      expect(prefsOnlyJson.matchedJobs[0].unknowns.some((u: string) => /My Choices Only/i.test(u))).toBe(true);

      // 5. Strict empty state when chosen location/mode has zero matches (never silently widens!)
      const emptyRes = await postRecommend(
        new NextRequest('http://localhost/api/user/resume/recommend', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            matchingMode: 'preferences_only',
            preferences: {
              targetRoles: ['Backend Developer'],
              preferredCities: ['Pune'],
              workModes: ['onsite'],
              experienceLevel: 'intern'
            }
          })
        })
      );
      expect(emptyRes.status).toBe(200);
      const emptyJson = await emptyRes.json();
      expect(emptyJson.matchedJobs).toHaveLength(0);
      expect(emptyJson.diagnostics.excludedByLocation).toBeGreaterThan(0);

      // Still persisted intact (not overwritten by AI suggestions)
      const profAfterRes = await getProfile();
      const profAfterJson = await profAfterRes.json();
      expect(profAfterJson.user.preferences.experienceLevel).toBe('intern');
    } finally {
      await prisma.job.deleteMany({ where: { job_id: { in: [ukSeniorMlId, blrInternId] } } });
    }
  });

  it('keeps AI consent withdrawn after a later resume upload', async () => {
    await prisma.user.update({
      where: { id: userId },
      data: { tosAcceptedAt: new Date(), llmConsentGivenAt: null }
    });
    const pdfDoc = await PDFDocument.create();
    pdfDoc.addPage().drawText('Rohan Verma\nSkills: React TypeScript', {
      x: 50, y: 700, size: 12, font: await pdfDoc.embedFont(StandardFonts.Helvetica)
    });
    const form = new FormData();
    form.append('resume', new File([Buffer.from(await pdfDoc.save())], 'cv.pdf', { type: 'application/pdf' }));
    const res = await handleUserResumeUpload(
      new NextRequest('http://localhost/api/user/resume', { method: 'POST', body: form }),
      { r2Client: { send: async () => ({}) } as Pick<S3Client, 'send'> }
    );
    expect(res.status).toBe(200);
    expect((await prisma.user.findUnique({ where: { id: userId } }))?.llmConsentGivenAt).toBeNull();
  });
});
