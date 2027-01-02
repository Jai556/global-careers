import { NextRequest, NextResponse } from 'next/server';
import { auth } from '@/auth';
import { prisma } from '@/lib/prisma';
import { generateJobChatReply, type ChatMessage, type JobChatContext } from '@/lib/llmClient';
import { checkRateLimit, createRateLimitHeaders, extractClientIp } from '@/lib/rateLimit';
import { scoreJobForResume } from '@/lib/resume/analyzeResume';
import { getErrorMessage } from '@/lib/errorMessage';

const MAX_MESSAGES = 10;
const MAX_USER_MESSAGE_CHARS = 1500;
const RATE_WINDOW_MS = 60 * 60 * 1000;

function sanitizeClientJobContext(input: unknown): JobChatContext {
  if (!input || typeof input !== 'object') return {};
  const raw = input as Record<string, unknown>;
  return {
    company_name: typeof raw.company_name === 'string' ? raw.company_name.slice(0, 120) : undefined,
    job_title: typeof raw.job_title === 'string' ? raw.job_title.slice(0, 160) : undefined,
    location: typeof raw.location === 'string' ? raw.location.slice(0, 160) : undefined,
    country: typeof raw.country === 'string' ? raw.country.slice(0, 80) : undefined,
    salary_min: typeof raw.salary_min === 'number' ? raw.salary_min : null,
    salary_max: typeof raw.salary_max === 'number' ? raw.salary_max : null,
    salary_currency: typeof raw.salary_currency === 'string' ? raw.salary_currency.slice(0, 12) : null,
    skills: Array.isArray(raw.skills)
      ? raw.skills.filter((s: unknown): s is string => typeof s === 'string').slice(0, 25).map((s: string) => s.slice(0, 40))
      : undefined,
    visa_sponsorship: typeof raw.visa_sponsorship === 'boolean' ? raw.visa_sponsorship : undefined,
    job_description: typeof raw.job_description === 'string' ? raw.job_description.slice(0, 4000) : undefined
  };
}

export async function POST(req: NextRequest) {
  try {
    let sessionUserId: string | null = null;
    try {
      const session = await auth();
      sessionUserId = session?.user?.id || null;
      if (!sessionUserId && session?.user?.email) {
        const u = await prisma.user.findUnique({
          where: { email: session.user.email.toLowerCase().trim() },
          select: { id: true }
        });
        sessionUserId = u?.id || null;
      }
    } catch {
      sessionUserId = null;
    }

    const rateKey = sessionUserId ? `chat:user:${sessionUserId}` : `chat:ip:${extractClientIp(req)}`;
    const rateLimit = sessionUserId ? 20 : 5;
    const rate = await checkRateLimit({ key: rateKey, limit: rateLimit, windowMs: RATE_WINDOW_MS });

    if (!rate.allowed) {
      return NextResponse.json(
        { error: 'Rate limit exceeded. Please try again later.' },
        { status: 429, headers: createRateLimitHeaders(rate) }
      );
    }

    const body = await req.json();
    const { messages, jobContext, jobId } = body || {};

    if (!messages || !Array.isArray(messages) || messages.length === 0) {
      return NextResponse.json({ error: 'Messages are required' }, { status: 400 });
    }

    if (messages.length > MAX_MESSAGES) {
      return NextResponse.json(
        { error: `Conversation history exceeds max ${MAX_MESSAGES} messages` },
        { status: 400 }
      );
    }

    const normalizedMessages: ChatMessage[] = [];
    for (const msg of messages) {
      const role = msg?.role === 'user' || msg?.role === 'assistant' || msg?.role === 'model' ? msg.role : 'user';
      const content = typeof msg?.content === 'string' ? msg.content : '';
      if (!content.trim()) {
        return NextResponse.json({ error: 'Message content cannot be empty' }, { status: 400 });
      }
      if (role === 'user' && content.length > MAX_USER_MESSAGE_CHARS) {
        return NextResponse.json(
          { error: `User message exceeds ${MAX_USER_MESSAGE_CHARS} characters` },
          { status: 400 }
        );
      }
      normalizedMessages.push({ role, content: content.slice(0, MAX_USER_MESSAGE_CHARS) });
    }

    // Load canonical job details from PostgreSQL when jobId is supplied instead of trusting client context
    const requestedJobId = typeof jobId === 'string' ? jobId : typeof jobContext?.job_id === 'string' ? jobContext.job_id : null;
    let resolvedJobContext: JobChatContext & { remote_status?: string; experience_required?: string } = {};
    if (requestedJobId) {
      const dbJob = await prisma.job.findUnique({
        where: { job_id: requestedJobId },
        select: {
          company_name: true,
          job_title: true,
          location: true,
          country: true,
          remote_status: true,
          experience_required: true,
          salary_min: true,
          salary_max: true,
          salary_currency: true,
          skills: true,
          visa_sponsorship: true,
          job_description: true
        }
      });
      if (dbJob) {
        resolvedJobContext = dbJob;
      }
    }

    if (!resolvedJobContext.company_name && jobContext) {
      resolvedJobContext = sanitizeClientJobContext(jobContext);
    }

    let resumeMatchMeta: {
      hasResume: boolean;
      llmConsentGranted: boolean;
      matchScore?: number;
      matchedSkills?: string[];
      fitReason?: string;
    } = {
      hasResume: false,
      llmConsentGranted: false
    };

    if (sessionUserId) {
      const candidate = await prisma.user.findUnique({
        where: { id: sessionUserId },
        select: {
          resumeParsedText: true,
          llmConsentGivenAt: true,
          preferences: true
        }
      });

      if (candidate?.resumeParsedText?.trim()) {
        const localFit = scoreJobForResume(
          {
            job_id: requestedJobId || 'chat_job',
            job_title: resolvedJobContext.job_title || 'Role',
            company_name: resolvedJobContext.company_name || 'Company',
            company_website: null,
            company_logo_url: null,
            location: resolvedJobContext.location || '',
            country: resolvedJobContext.country || '',
            remote_status: resolvedJobContext.remote_status || 'remote',
            experience_required: resolvedJobContext.experience_required || '',
            application_url: '',
            skills: resolvedJobContext.skills || [],
            job_description: resolvedJobContext.job_description || ''
          },
          candidate.resumeParsedText,
          candidate.preferences?.targetRoles || [],
          candidate.preferences?.preferredCities || [],
          candidate.preferences
            ? {
                workModes: candidate.preferences.workModes,
                experienceLevel: candidate.preferences.experienceLevel,
                minSalary: candidate.preferences.minSalary,
                minStipend: candidate.preferences.minStipend,
                visaOnly: candidate.preferences.visaOnly
              }
            : undefined
        );

        resumeMatchMeta = {
          hasResume: true,
          llmConsentGranted: Boolean(candidate.llmConsentGivenAt),
          matchScore: localFit.matchScore,
          matchedSkills: localFit.matchedSkills,
          fitReason: localFit.fitReason
        };

        // The score above is computed here. The resume itself only leaves with the user's consent.
        if (candidate.llmConsentGivenAt) {
          resolvedJobContext.candidateResume = {
            resumeText: candidate.resumeParsedText,
            targetRoles: candidate.preferences?.targetRoles || [],
            preferredCities: candidate.preferences?.preferredCities || [],
            workModes: candidate.preferences?.workModes || [],
            experienceLevel: candidate.preferences?.experienceLevel || undefined,
            matchScore: localFit.matchScore,
            matchedSkills: localFit.matchedSkills
          };
        }
      }
    }

    const reply = await generateJobChatReply(normalizedMessages, resolvedJobContext);
    return NextResponse.json(
      {
        content: reply.content,
        provider: reply.provider,
        model: reply.model,
        resumeMatch: resumeMatchMeta
      },
      { headers: createRateLimitHeaders(rate) }
    );
  } catch (error) {
    console.error('[Chat API Error]:', error);
    return NextResponse.json({ error: getErrorMessage(error) || 'Chat request failed' }, { status: 500 });
  }
}
