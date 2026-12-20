import { GoogleGenAI } from '@google/genai';
import { inferExperienceLevelFromText, inferRolesFromResume, type ParsedResumeResult } from './parseResume';
import { getErrorMessage } from '@/lib/errorMessage';

export interface ResumePreferenceRecommendation {
  targetRoles: string[];
  preferredCities: string[];
  workModes: Array<'remote' | 'onsite' | 'hybrid'>;
  experienceLevel: 'intern' | 'graduate' | 'entry' | 'mid' | 'senior';
  detectedSkills: string[];
  summary: string;
  suitabilityAdvice: string;
  usedLlm: boolean;
}

export interface MatchedJobRecommendation {
  job_id: string;
  job_title: string;
  company_name: string;
  company_website: string | null;
  company_logo_url: string | null;
  location: string;
  country: string;
  remote_status: string;
  application_url: string;
  matchScore: number;
  matchedSkills: string[];
  fitReason: string;
}

const KNOWN_SKILLS_MATCH = [
  'python', 'javascript', 'typescript', 'react', 'next.js', 'node.js', 'angular', 'vue',
  'express', 'nestjs', 'fastapi', 'django', 'flask', 'spring boot', 'java', 'go', 'rust',
  'c++', 'c#', 'ruby', 'rails', 'php', 'swift', 'kotlin', 'flutter', 'react native',
  'postgresql', 'mysql', 'sql', 'mongodb', 'redis', 'kafka', 'docker', 'kubernetes',
  'terraform', 'aws', 'gcp', 'azure', 'linux', 'ci/cd', 'git', 'rest api', 'graphql',
  'microservices', 'machine learning', 'deep learning', 'pytorch', 'tensorflow', 'nlp',
  'llm', 'langchain', 'data science', 'pandas', 'spark', 'airflow', 'tailwind', 'figma',
  'playwright', 'selenium', 'jest', 'vitest'
];

export function extractResumeKeywords(resumeText: string): string[] {
  const lower = resumeText.toLowerCase();
  return KNOWN_SKILLS_MATCH.filter(skill => {
    const escaped = skill.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    return new RegExp(`(?:^|[^a-z0-9])${escaped}(?=$|[^a-z0-9])`, 'i').test(lower);
  });
}

export function scoreJobForResume(
  job: {
    job_id: string;
    job_title: string;
    company_name: string;
    company_website: string | null;
    company_logo_url: string | null;
    location: string;
    country: string;
    remote_status: string;
    application_url: string;
    skills?: string[];
    job_description?: string;
    experience_required?: string;
  },
  resumeText: string,
  targetRoles: string[] = [],
  preferredCities: string[] = []
): MatchedJobRecommendation {
  const lowerResume = resumeText.toLowerCase();
  const resumeSkills = extractResumeKeywords(resumeText);
  const titleLower = (job.job_title || '').toLowerCase();
  const descLower = `${job.job_title || ''} ${(job.skills || []).join(' ')} ${(job.job_description || '').slice(0, 2500)}`.toLowerCase();

  // 1. Skill overlap score
  const explicitJobSkills = (job.skills || []).map(s => s.trim()).filter(Boolean);
  const resumeMatchedSkills = resumeSkills.filter(sk => descLower.includes(sk));
  const explicitMatched = explicitJobSkills.filter(sk => lowerResume.includes(sk.toLowerCase()));
  const matchedSkills = Array.from(new Set([...explicitMatched, ...resumeMatchedSkills])).slice(0, 6);

  let score = 20; // base baseline
  score += Math.min(45, matchedSkills.length * 10);

  // 2. Role match score
  const roleHits = targetRoles.filter(role => {
    const tokens = role.toLowerCase().split(/[\s/,]+/).filter(t => t.length >= 3);
    return tokens.length > 0 && tokens.some(tok => titleLower.includes(tok));
  });
  if (roleHits.length > 0) {
    score += 25;
  }

  // 3. Location / Country / Remote preference bonus
  if ((job.remote_status || '').toLowerCase() === 'remote') {
    score += 10;
  } else if (
    preferredCities.some(
      c =>
        c &&
        ((job.location || '').toLowerCase().includes(c.toLowerCase()) ||
          (job.country || '').toLowerCase().includes(c.toLowerCase()))
    )
  ) {
    score += 10;
  }

  score = Math.min(99, Math.max(15, score));

  const reasons: string[] = [];
  if (roleHits.length > 0) reasons.push(`Matches target role (${roleHits[0]})`);
  if (matchedSkills.length > 0) reasons.push(`Skills match: ${matchedSkills.slice(0, 3).join(', ')}`);
  if ((job.remote_status || '').toLowerCase() === 'remote') reasons.push('Remote friendly');

  return {
    job_id: job.job_id,
    job_title: job.job_title,
    company_name: job.company_name,
    company_website: job.company_website,
    company_logo_url: job.company_logo_url,
    location: job.location,
    country: job.country,
    remote_status: job.remote_status,
    application_url: job.application_url,
    matchScore: score,
    matchedSkills,
    fitReason: reasons.join(' · ') || 'General software engineering fit'
  };
}

export async function analyzeResumeAndPreferences(
  resumeText: string,
  parsedHint?: Partial<ParsedResumeResult>,
  options: { allowLlm?: boolean } = {}
): Promise<ResumePreferenceRecommendation> {
  const skills = parsedHint?.skills && parsedHint.skills.length > 0
    ? parsedHint.skills
    : extractResumeKeywords(resumeText);

  const deterministicRoles = parsedHint?.suggestedRoles && parsedHint.suggestedRoles.length > 0
    ? parsedHint.suggestedRoles
    : inferRolesFromResume(resumeText, skills);

  const deterministicLevel =
    parsedHint?.experienceLevel || inferExperienceLevelFromText(resumeText);

  const deterministicCities = parsedHint?.suggestedCities || [];
  const deterministicWorkModes: Array<'remote' | 'onsite' | 'hybrid'> =
    parsedHint?.suggestedWorkModes && parsedHint.suggestedWorkModes.length > 0
      ? parsedHint.suggestedWorkModes
      : ['remote', 'onsite', 'hybrid'];

  const fallbackSummary = skills.length > 0
    ? `Detected strong background in ${skills.slice(0, 6).join(', ')}. Best suited for ${deterministicRoles.slice(0, 3).join(', ')} roles at the ${deterministicLevel} level.`
    : `Resume processed. Recommended starting roles: ${deterministicRoles.slice(0, 3).join(', ')} (${deterministicLevel} level).`;

  const fallbackAdvice = `Focus your applications on ${deterministicRoles.slice(0, 3).join(', ')} openings${
    deterministicCities.length > 0 ? ` in ${deterministicCities.slice(0, 3).join(', ')} or Remote` : ' (including Remote opportunities)'
  }.`;

  if (!options.allowLlm || !resumeText.trim()) {
    return {
      targetRoles: deterministicRoles,
      preferredCities: deterministicCities,
      workModes: deterministicWorkModes,
      experienceLevel: deterministicLevel,
      detectedSkills: skills,
      summary: fallbackSummary,
      suitabilityAdvice: fallbackAdvice,
      usedLlm: false
    };
  }

  const geminiApiKey = process.env.GEMINI_API_KEY;
  const geminiModel = process.env.GEMINI_MODEL || 'gemini-3.5-flash-lite';
  const hfApiKey = process.env.HF_API_KEY || process.env.HF_TOKEN;
  const hfModel = process.env.HF_MODEL || 'openai/gpt-oss-120b:fastest';

  const prompt = `Analyze this candidate resume and return ONLY a valid JSON object (no markdown fences) with these exact keys:
{
  "targetRoles": ["3 to 5 specific job titles matching the candidate's actual background and domain"],
  "experienceLevel": "one of: intern, graduate, entry, mid, senior",
  "preferredCities": ["up to 4 cities mentioned or suitable (exclude Remote here)"],
  "workModes": ["subset of remote, hybrid, onsite"],
  "summary": "2 concise sentences summarizing candidate strengths",
  "suitabilityAdvice": "2 concise actionable sentences telling which roles & preferences fit best and why they should apply"
}

Resume text (truncated to 6000 chars):
${resumeText.slice(0, 6000)}`;

  const normalizeAiPayload = (rawText: string): ResumePreferenceRecommendation | null => {
    const cleaned = rawText.trim().replace(/^```json\s*/i, '').replace(/```$/, '').trim();
    const jsonSlice = cleaned.match(/\{[\s\S]*\}/)?.[0] || cleaned;
    const parsedJson = JSON.parse(jsonSlice);

    const validLevels = new Set(['intern', 'graduate', 'entry', 'mid', 'senior']);
    const validModes = new Set(['remote', 'onsite', 'hybrid']);

    const aiRoles = Array.isArray(parsedJson.targetRoles)
      ? parsedJson.targetRoles.filter((r: unknown): r is string => typeof r === 'string' && r.trim().length > 1).slice(0, 5)
      : [];
    const aiCities = Array.isArray(parsedJson.preferredCities)
      ? parsedJson.preferredCities
          .filter((c: unknown): c is string => typeof c === 'string' && c.trim().length > 1 && c.trim().toLowerCase() !== 'remote')
          .slice(0, 5)
      : [];
    const aiModes = Array.isArray(parsedJson.workModes)
      ? parsedJson.workModes.filter((m: unknown): m is 'remote' | 'onsite' | 'hybrid' => typeof m === 'string' && validModes.has(m))
      : [];
    const aiLevel = validLevels.has(parsedJson.experienceLevel) ? parsedJson.experienceLevel : deterministicLevel;

    return {
      targetRoles: aiRoles.length > 0 ? aiRoles : deterministicRoles,
      preferredCities: aiCities.length > 0 ? aiCities : deterministicCities,
      workModes: aiModes.length > 0 ? aiModes : deterministicWorkModes,
      experienceLevel: aiLevel,
      detectedSkills: skills,
      summary: typeof parsedJson.summary === 'string' && parsedJson.summary.trim() ? parsedJson.summary.trim() : fallbackSummary,
      suitabilityAdvice:
        typeof parsedJson.suitabilityAdvice === 'string' && parsedJson.suitabilityAdvice.trim()
          ? parsedJson.suitabilityAdvice.trim()
          : fallbackAdvice,
      usedLlm: true
    };
  };

  if (geminiApiKey) {
    try {
      const ai = new GoogleGenAI({ apiKey: geminiApiKey });
      const response = await ai.models.generateContent({
        model: geminiModel,
        contents: [{ role: 'user', parts: [{ text: prompt }] }],
        config: { responseMimeType: 'application/json' }
      });

      const result = response?.text ? normalizeAiPayload(response.text) : null;
      if (result) return result;
    } catch (err) {
      console.warn('[AI Resume Analyzer Gemini Fallback]:', getErrorMessage(err) || err);
    }
  }

  if (hfApiKey) {
    try {
      const hfRes = await fetch('https://router.huggingface.co/v1/chat/completions', {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${hfApiKey}`,
          'Content-Type': 'application/json'
        },
        body: JSON.stringify({
          model: hfModel,
          messages: [{ role: 'user', content: prompt }],
          max_tokens: 450
        }),
        signal: AbortSignal.timeout(15000)
      });
      if (hfRes.ok) {
        const data = await hfRes.json();
        const hfText = data?.choices?.[0]?.message?.content;
        const result = typeof hfText === 'string' ? normalizeAiPayload(hfText) : null;
        if (result) return result;
      }
    } catch (err) {
      console.warn('[AI Resume Analyzer HF Fallback]:', getErrorMessage(err) || err);
    }
  }

  return {
    targetRoles: deterministicRoles,
    preferredCities: deterministicCities,
    workModes: deterministicWorkModes,
    experienceLevel: deterministicLevel,
    detectedSkills: skills,
    summary: fallbackSummary,
    suitabilityAdvice: fallbackAdvice,
    usedLlm: false
  };
}
