import { greenhousePay, type GreenhousePayInput } from './ingestion/listedPay';
import { ashbyCompensation, leverCompensation } from './compensation';
import { detectAtsFromUrl } from '@/lib/security/urlValidator';

export interface ScannedJobItem {
  id?: string;
  title: string;
  url: string;
  location: string;
  atsType: string;
  description?: string;
  workplaceType?: string;
  employmentType?: string;
  isRemote?: boolean;
  publishedAt?: string;
  compensation?: ReturnType<typeof leverCompensation> | NonNullable<ReturnType<typeof greenhousePay>>;
}

export interface GreenhouseBoardJob {
  id: string | number;
  title: string;
  absolute_url: string;
  location?: { name?: string };
  content?: string;
  metadata?: { name: string; value: string | null }[];
  pay_input_ranges?: GreenhousePayInput[];
  first_published?: string;
  updated_at?: string;
  language?: string;
}

interface LeverBoardJob {
  id?: string;
  text?: string;
  applyUrl?: string;
  hostedUrl?: string;
  categories?: { location?: string; allLocations?: string[]; commitment?: string };
  descriptionPlain?: string;
  description?: string;
  salaryRange?: Parameters<typeof leverCompensation>[0];
  createdAt?: number;
}

interface AshbyBoardJob {
  id?: string;
  title?: string;
  jobUrl?: string;
  applyUrl?: string;
  isListed?: boolean;
  location?: string;
  isRemote?: boolean;
  descriptionPlain?: string;
  descriptionHtml?: string;
  workplaceType?: string;
  employmentType?: string;
  compensation?: Parameters<typeof ashbyCompensation>[0];
  publishedAt?: string;
}

export function extractGreenhouseToken(url: string): string | null {
  try {
    const parsed = new URL(url);
    const forParam = parsed.searchParams.get('for') || parsed.searchParams.get('token');
    if (forParam) return forParam.toLowerCase();
    const parts = parsed.pathname.split('/').filter(Boolean);
    if (parts.length > 0 && parts[0] !== 'embed') {
      return parts[0].toLowerCase();
    }
  } catch {}
  return null;
}

export function extractSlugFromPath(url: string): string | null {
  try {
    const parsed = new URL(url);
    const parts = parsed.pathname.split('/').filter(Boolean);
    return parts.length > 0 ? parts[0].toLowerCase() : null;
  } catch {
    return null;
  }
}

export function normalizeGreenhouseApplyUrl(token: string, rawJob: { id?: unknown; absolute_url?: unknown } | null, fallbackUrl: string): string {
  const absUrl = String(rawJob?.absolute_url || '');
  const jobId = rawJob?.id;
  const needsDirectEmbed =
    Boolean(token && jobId) &&
    (!absUrl || !absUrl.toLowerCase().includes('greenhouse.io') || absUrl.toLowerCase().includes('gh_jid='));

  if (needsDirectEmbed) {
    return `https://job-boards.greenhouse.io/embed/job_app?for=${encodeURIComponent(token)}&token=${encodeURIComponent(String(jobId))}`;
  }
  return absUrl || fallbackUrl;
}

export function normalizeLeverApplyUrl(rawJob: Pick<LeverBoardJob, 'applyUrl' | 'hostedUrl'> | null, fallbackUrl: string): string {
  if (rawJob?.applyUrl) return String(rawJob.applyUrl);
  if (rawJob?.hostedUrl) {
    const clean = String(rawJob.hostedUrl).replace(/\/$/, '');
    return clean.endsWith('/apply') ? clean : `${clean}/apply`;
  }
  return fallbackUrl;
}

export function normalizeAshbyApplyUrl(rawJob: Pick<AshbyBoardJob, 'applyUrl' | 'jobUrl'> | null, fallbackUrl: string): string {
  if (rawJob?.applyUrl) return String(rawJob.applyUrl);
  if (rawJob?.jobUrl) {
    const clean = String(rawJob.jobUrl).replace(/\/$/, '');
    return clean.endsWith('/application') ? clean : `${clean}/application`;
  }
  return fallbackUrl;
}

export function discoverEmbeddedAtsUrlFromHtml(html: string, baseUrl: string): string | null {
  const candidates: string[] = [];
  const attrRegex = /(?:href|src)=["']([^"']*(?:greenhouse\.io|lever\.co|ashbyhq\.com)[^"']*)["']/gi;
  const base = new URL(baseUrl);

  for (const match of html.matchAll(attrRegex)) {
    const raw = match[1]?.trim();
    if (!raw) continue;
    try {
      candidates.push(new URL(raw, base).toString());
    } catch {}
  }

  for (const candidate of candidates) {
    const detected = detectAtsFromUrl(candidate);
    if (detected === 'greenhouse' && extractGreenhouseToken(candidate)) return candidate;
    if ((detected === 'lever' || detected === 'ashby') && extractSlugFromPath(candidate)) return candidate;
  }
  return null;
}

export async function fetchAtsBoardJobs(
  boardUrl: string,
  atsType: string,
  fetchImpl: typeof fetch = fetch,
  options: { includeContent?: boolean; requireComplete?: boolean } = {}
): Promise<ScannedJobItem[]> {
  function unavailable() {
    if (options.requireComplete) throw new Error('Board did not return a complete listing snapshot');
    return [];
  }
  if (atsType === 'greenhouse') {
    const token = extractGreenhouseToken(boardUrl);
    if (!token) return unavailable();
    const contentQuery = options.includeContent ? '?content=true&pay_transparency=true' : '';
    const res = await fetchImpl(`https://boards-api.greenhouse.io/v1/boards/${encodeURIComponent(token)}/jobs${contentQuery}`, {
      headers: { Accept: 'application/json' },
      redirect: 'error',
      signal: AbortSignal.timeout(25000)
    });
    if (!res.ok) return unavailable();
    const data: { jobs?: GreenhouseBoardJob[] } | null = await res.json();
    if (!Array.isArray(data?.jobs)) return unavailable();
    if (options.requireComplete && data.jobs.some((job: { id?: unknown; title?: unknown } | null) =>
      !job?.id || typeof job.title !== 'string' || !job.title.trim())) return unavailable();
    return data.jobs.filter(Boolean).map(j => ({
      id: j.id ? String(j.id) : undefined,
      title: j.title || 'Open Role',
      url: normalizeGreenhouseApplyUrl(token, j, boardUrl),
      location: j.location?.name || 'Remote / Global',
      atsType: 'greenhouse',
      description: typeof j.content === 'string' ? j.content : '',
      workplaceType: j.metadata?.find(m => m.name === 'Workplace Type')?.value || '',
      compensation: greenhousePay(j.pay_input_ranges) ?? undefined,
      publishedAt: j.first_published || undefined
    }));
  }

  if (atsType === 'lever') {
    const slug = extractSlugFromPath(boardUrl);
    if (!slug) return unavailable();
    const apiHost = new URL(boardUrl).hostname === 'jobs.eu.lever.co' ? 'api.eu.lever.co' : 'api.lever.co';
    const res = await fetchImpl(`https://${apiHost}/v0/postings/${encodeURIComponent(slug)}?mode=json`, {
      headers: { Accept: 'application/json' },
      redirect: 'error',
      signal: AbortSignal.timeout(25000)
    });
    if (!res.ok) return unavailable();
    const data: LeverBoardJob[] | null = await res.json();
    if (!Array.isArray(data)) return unavailable();
    if (options.requireComplete && data.some(job => !job?.id || typeof job.text !== 'string' || !job.text.trim())) return unavailable();
    return data.filter(Boolean).map(j => ({
      id: j.id ? String(j.id) : undefined,
      title: j.text || 'Open Role',
      url: normalizeLeverApplyUrl(j, boardUrl),
      location: j.categories?.location || j.categories?.allLocations?.[0] || 'Remote / Global',
      atsType: 'lever',
      description: j.descriptionPlain || j.description || '',
      workplaceType: j.categories?.commitment || '',
      employmentType: j.categories?.commitment || '',
      compensation: leverCompensation(j.salaryRange),
      publishedAt: j.createdAt ? new Date(j.createdAt).toISOString() : undefined
    }));
  }

  if (atsType === 'ashby') {
    const slug = extractSlugFromPath(boardUrl);
    if (!slug) return unavailable();
    const res = await fetchImpl(`https://api.ashbyhq.com/posting-api/job-board/${encodeURIComponent(slug)}?includeCompensation=true`, {
      headers: { Accept: 'application/json' },
      redirect: 'error',
      signal: AbortSignal.timeout(25000)
    });
    if (!res.ok) return unavailable();
    const data: { jobs?: AshbyBoardJob[] } | null = await res.json();
    if (!Array.isArray(data?.jobs)) return unavailable();
    if (options.requireComplete && data.jobs.some((job: { isListed?: boolean; jobUrl?: unknown; title?: unknown } | null) =>
      !job || (job.isListed !== false && (typeof job.jobUrl !== 'string' || typeof job.title !== 'string' || !job.title.trim())))) return unavailable();
    return data.jobs
      .filter(j => j && j.isListed !== false)
      .map(j => ({
        id: j.id ? String(j.id) : undefined,
        title: j.title || 'Open Role',
        url: normalizeAshbyApplyUrl(j, boardUrl),
        location: j.location || (j.isRemote ? 'Remote' : 'Global'),
        atsType: 'ashby',
        description: j.descriptionPlain || j.descriptionHtml || '',
        workplaceType: j.workplaceType || '',
        employmentType: j.employmentType || '',
        compensation: ashbyCompensation(j.compensation),
        isRemote: Boolean(j.isRemote),
        publishedAt: j.publishedAt || undefined
      }));
  }

  return unavailable();
}
