import { GoogleGenAI } from '@google/genai';

export interface ChatMessage {
  role: 'user' | 'assistant' | 'model';
  content: string;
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
}

export interface LlmDependencies {
  geminiFactory?: (apiKey: string) => {
    models: {
      generateContent: (params: any) => Promise<{ text?: string }>;
    };
  };
  fetchFn?: typeof fetch;
}

const HF_ROUTER_URL = 'https://router.huggingface.co/v1/chat/completions';

export function buildSystemPrompt(jobContext: JobChatContext = {}): string {
  return `You are a helpful career and company assistant.
You are answering questions about the following company and job:
Company: ${jobContext.company_name || 'Unknown'}
Role: ${jobContext.job_title || 'Unknown'}
Location: ${jobContext.location || 'Unknown'} (${jobContext.country || 'Unknown'})
Salary: ${jobContext.salary_min ?? 'N/A'} to ${jobContext.salary_max ?? 'N/A'} ${jobContext.salary_currency || ''}
Required Skills: ${(jobContext.skills || []).join(', ')}
Visa Sponsorship: ${jobContext.visa_sponsorship ? 'Yes' : 'No'}
Description: ${jobContext.job_description || ''}

Answer the user's questions accurately based ONLY on this context. Be concise and professional. If you don't know the answer based on the context, say so gracefully.`;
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
    } catch (geminiError: any) {
      console.error(
        JSON.stringify({
          event: 'llm_fallback',
          primaryProvider: 'gemini',
          primaryModel: geminiModel,
          fallbackProvider: 'huggingface_router',
          fallbackModel: hfModel,
          error: geminiError?.message || String(geminiError)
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
    } catch (hfError: any) {
      console.error(
        JSON.stringify({
          event: 'llm_secondary_failed',
          provider: 'huggingface_router',
          model: hfModel,
          error: hfError?.message || String(hfError)
        })
      );
    }
  }

  return {
    content: 'Both Gemini and HuggingFace Inference Router are currently unavailable. Please verify GEMINI_API_KEY or HF_API_KEY in .env.local.',
    provider: 'fallback',
    model: 'none'
  };
}
