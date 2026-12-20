import { describe, it, expect, afterEach, vi } from 'vitest';
import { generateJobChatReply } from '@/lib/llmClient';

describe('FIX 2: Web LLM client (@google/genai + HF Router fallback)', () => {
  const originalEnv = { ...process.env };

  afterEach(() => {
    process.env = { ...originalEnv };
    vi.restoreAllMocks();
  });

  it('uses configurable GEMINI_MODEL with @google/genai when primary succeeds', async () => {
    process.env.GEMINI_API_KEY = 'fake-gemini-key';
    process.env.GEMINI_MODEL = 'gemini-3.8-flash';
    delete process.env.HF_API_KEY;

    let observedModel = '';
    let observedSystem = '';

    const result = await generateJobChatReply(
      [{ role: 'user', content: 'Does this sponsor a visa?' }],
      {
        company_name: 'Stripe',
        job_title: 'Software Engineer',
        visa_sponsorship: true
      },
      {
        geminiFactory: () => ({
          models: {
            generateContent: async (params) => {
              observedModel = params.model;
              observedSystem = typeof params.config?.systemInstruction === 'string' ? params.config.systemInstruction : '';
              return { text: 'Yes, Stripe offers visa sponsorship for this role.' };
            }
          }
        })
      }
    );

    expect(result.provider).toBe('gemini');
    expect(result.model).toBe('gemini-3.8-flash');
    expect(observedModel).toBe('gemini-3.8-flash');
    expect(observedSystem).toContain('Stripe');
    expect(result.content).toContain('visa sponsorship');
  });

  it('falls back to HuggingFace OpenAI-compatible Router and logs telemetry when Gemini fails', async () => {
    process.env.GEMINI_API_KEY = 'fake-gemini-key';
    process.env.GEMINI_MODEL = 'gemini-3.5-flash-lite';
    process.env.HF_API_KEY = 'fake-hf-token';
    process.env.HF_MODEL = 'openai/gpt-oss-120b:fastest';

    const consoleErrorSpy = vi.spyOn(console, 'error').mockImplementation(() => {});

    let routerUrl = '';
    let routerAuth = '';
    let routerBody = { model: "", messages: [] as { role: string; content: string }[] };

    const fakeFetch: typeof fetch = async (url, init) => {
      routerUrl = String(url);
      const headers = (init?.headers || {}) as Record<string, string>;
      routerAuth = headers.Authorization;
      routerBody = JSON.parse(String(init?.body || '{}'));
      return new Response(
        JSON.stringify({
          choices: [{ message: { content: 'Router says: Backend experience required.' } }]
        }),
        { status: 200, headers: { 'Content-Type': 'application/json' } }
      );
    };

    const result = await generateJobChatReply(
      [{ role: 'user', content: 'What skills are needed?' }],
      { company_name: 'Vercel', job_title: 'Backend Engineer', skills: ['TypeScript', 'PostgreSQL'] },
      {
        geminiFactory: () => ({
          models: {
            generateContent: async () => {
              throw new Error('503 model overloaded');
            }
          }
        }),
        fetchFn: fakeFetch
      }
    );

    expect(result.provider).toBe('huggingface');
    expect(result.model).toBe('openai/gpt-oss-120b:fastest');
    expect(result.content).toBe('Router says: Backend experience required.');
    expect(routerUrl).toBe('https://router.huggingface.co/v1/chat/completions');
    expect(routerAuth).toBe('Bearer fake-hf-token');
    expect(routerBody.model).toBe('openai/gpt-oss-120b:fastest');
    expect(routerBody.messages[0].role).toBe('system');
    expect(routerBody.messages[1].content).toBe('What skills are needed?');

    expect(consoleErrorSpy).toHaveBeenCalled();
    const logged = JSON.parse(String(consoleErrorSpy.mock.calls[0][0]));
    expect(logged.event).toBe('llm_fallback');
    expect(logged.primaryProvider).toBe('gemini');
    expect(logged.fallbackProvider).toBe('huggingface_router');
  });
});
