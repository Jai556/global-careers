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
});
