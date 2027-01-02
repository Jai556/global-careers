import { GoogleGenAI, type GenerateContentParameters } from '@google/genai';
import { getErrorMessage } from '@/lib/errorMessage';

export interface ChatMessage {
  role: 'user' | 'assistant' | 'model';
  content: string;
}

export interface CandidateResumeContext {
  resumeText?: string;
  targetRoles?: string[];
  preferredCities?: string[];
  workModes?: string[];
  experienceLevel?: string;
  matchScore?: number;
  matchedSkills?: string[];
}

export interface JobChatContext {
  company_name?: string;
  job_title?: string;
  location?: string;
  country?: string;
  salary_min?: number | null;
  salary_max?: number | null;
  salary_currency?: string | null;
  skills?: string[];
  visa_sponsorship?: boolean;
  job_description?: string;
  candidateResume?: CandidateResumeContext;
}

export interface LlmDependencies {
  geminiFactory?: (apiKey: string) => {
    models: {
      generateContent: (params: GenerateContentParameters) => Promise<{ text?: string }>;
    };
  };
  fetchFn?: typeof fetch;
}

const HF_ROUTER_URL = 'https://router.huggingface.co/v1/chat/completions';

export function buildSystemPrompt(jobContext: JobChatContext = {}): string {
  const resumeSection = jobContext.candidateResume?.resumeText
    ? `

--- CANDIDATE RESUME & PREFERENCES ---
Target Roles: ${(jobContext.candidateResume.targetRoles || []).join(', ') || 'Not specified'}
Experience Level: ${jobContext.candidateResume.experienceLevel || 'Not specified'}
Preferred Cities: ${(jobContext.candidateResume.preferredCities || []).join(', ') || 'Open / Remote'}
Work Modes: ${(jobContext.candidateResume.workModes || []).join(', ') || 'Not specified'}
Estimated Keyword Fit Score: ${jobContext.candidateResume.matchScore ?? 'N/A'}%
Matched Skills: ${(jobContext.candidateResume.matchedSkills || []).join(', ') || 'None detected'}
Candidate Resume Excerpt:
${jobContext.candidateResume.resumeText.slice(0, 4500)}

When the candidate asks if they are suitable, what job preferences fit them, or whether to apply, compare their resume and preferences directly against this job, highlight strengths and gaps honestly, recommend suitable preferences, and give a clear recommendation on whether they should apply.`
    : '';

  return `You are a helpful career and company assistant.
You are answering questions about the following company and job:
Company: ${jobContext.company_name || 'Unknown'}
Role: ${jobContext.job_title || 'Unknown'}
Location: ${jobContext.location || 'Unknown'} (${jobContext.country || 'Unknown'})
Salary: ${jobContext.salary_min || jobContext.salary_max ? `${jobContext.salary_min ?? 'not stated'} to ${jobContext.salary_max ?? 'not stated'} ${jobContext.salary_currency || ''}` : 'Not stated in the listing'}
Required Skills: ${(jobContext.skills || []).join(', ')}
Visa Sponsorship: ${jobContext.visa_sponsorship ? 'Mentioned in the listing' : 'Not stated, unless the description says so'}
Description: ${jobContext.job_description || ''}${resumeSection}

Answer the user's questions accurately based ONLY on this context. Be concise and professional. If you don't know the answer based on the context, say so gracefully. Never guess about visas or pay: if the listing does not state them, say you do not know and suggest asking the employer.`;
}

/**
 * Queries primary Gemini (@google/genai) and automatically falls back to
 * HuggingFace OpenAI-compatible Inference Router on error or missing key.
 */
export async function generateJobChatReply(
  messages: ChatMessage[],
  jobContext: JobChatContext,
  deps: LlmDependencies = {}
): Promise<{ content: string; provider: 'gemini' | 'huggingface' | 'fallback'; model: string }> {
  const systemInstruction = buildSystemPrompt(jobContext);
  const geminiApiKey = process.env.GEMINI_API_KEY;
  const geminiModel = process.env.GEMINI_MODEL || 'gemini-3.5-flash-lite';
  const hfApiKey = process.env.HF_API_KEY || process.env.HF_TOKEN;
  const hfModel = process.env.HF_MODEL || 'openai/gpt-oss-120b:fastest';
  const fetchImpl = deps.fetchFn || fetch;

  // Attempt 1: Google GenAI SDK (@google/genai)
  if (geminiApiKey) {
    try {
      const ai = deps.geminiFactory
        ? deps.geminiFactory(geminiApiKey)
        : new GoogleGenAI({ apiKey: geminiApiKey });

      const contents = messages.map(m => ({
        role: m.role === 'user' ? 'user' : 'model',
        parts: [{ text: m.content }]
      }));

      const response = await ai.models.generateContent({
        model: geminiModel,
        contents,
        config: {
          systemInstruction
        }
      });

      const responseText = response?.text?.trim();
      if (responseText) {
        return { content: responseText, provider: 'gemini', model: geminiModel };
      }
      throw new Error('Empty response returned from @google/genai');
    } catch (geminiError) {
      console.error(
        JSON.stringify({
          event: 'llm_fallback',
          primaryProvider: 'gemini',
          primaryModel: geminiModel,
          fallbackProvider: 'huggingface_router',
          fallbackModel: hfModel,
          error: getErrorMessage(geminiError) || String(geminiError)
        })
      );
    }
  }

  // Attempt 2: HuggingFace Inference Router (OpenAI-compatible /v1/chat/completions)
  if (hfApiKey) {
    try {
      const routerMessages = [
        { role: 'system', content: systemInstruction },
        ...messages.map(m => ({
          role: m.role === 'user' ? 'user' : 'assistant',
          content: m.content
        }))
      ];

      const hfResponse = await fetchImpl(HF_ROUTER_URL, {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${hfApiKey}`,
          'Content-Type': 'application/json'
        },
        body: JSON.stringify({
          model: hfModel,
          messages: routerMessages,
          max_tokens: 350
        }),
        signal: AbortSignal.timeout(15000)
      });

      if (!hfResponse.ok) {
        throw new Error(`HuggingFace Router responded with HTTP ${hfResponse.status}`);
      }

      const data = await hfResponse.json();
      const content = data?.choices?.[0]?.message?.content?.trim();
      if (!content) {
        throw new Error('HuggingFace Router response missing choices[0].message.content');
      }

      return { content, provider: 'huggingface', model: hfModel };
    } catch (hfError) {
      console.error(
        JSON.stringify({
          event: 'llm_secondary_failed',
          provider: 'huggingface_router',
          model: hfModel,
          error: getErrorMessage(hfError) || String(hfError)
        })
      );
    }
  }

  return {
    content: 'The AI assistant is not available right now. Please try again later.',
    provider: 'fallback',
    model: 'none'
  };
}
