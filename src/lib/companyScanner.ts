import { detectAtsFromUrl } from '@/lib/security/urlValidator';

export interface ScannedJobItem {
  title: string;
  url: string;
  location: string;
  atsType: string;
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

export function normalizeGreenhouseApplyUrl(token: string, rawJob: any, fallbackUrl: string): string {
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

export function normalizeLeverApplyUrl(rawJob: any, fallbackUrl: string): string {
  if (rawJob?.applyUrl) return String(rawJob.applyUrl);
  if (rawJob?.hostedUrl) {
    const clean = String(rawJob.hostedUrl).replace(/\/$/, '');
    return clean.endsWith('/apply') ? clean : `${clean}/apply`;
  }
  return fallbackUrl;
}

export function normalizeAshbyApplyUrl(rawJob: any, fallbackUrl: string): string {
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
  fetchImpl: typeof fetch = fetch
): Promise<ScannedJobItem[]> {
  if (atsType === 'greenhouse') {
    const token = extractGreenhouseToken(boardUrl);
    if (!token) return [];
    const res = await fetchImpl(`https://boards-api.greenhouse.io/v1/boards/${encodeURIComponent(token)}/jobs`, {
      headers: { Accept: 'application/json' },
      signal: AbortSignal.timeout(25000)
    });
    if (!res.ok) return [];
    const data = await res.json();
    return (data.jobs || []).map((j: any) => ({
      title: j.title || 'Open Role',
      url: normalizeGreenhouseApplyUrl(token, j, boardUrl),
      location: j.location?.name || 'Remote / Global',
      atsType: 'greenhouse'
    }));
  }

  if (atsType === 'lever') {
    const slug = extractSlugFromPath(boardUrl);
    if (!slug) return [];
    const res = await fetchImpl(`https://api.lever.co/v0/postings/${encodeURIComponent(slug)}?mode=json`, {
      headers: { Accept: 'application/json' },
      signal: AbortSignal.timeout(25000)
    });
    if (!res.ok) return [];
    const data = await res.json();
    if (!Array.isArray(data)) return [];
    return data.map((j: any) => ({
      title: j.text || 'Open Role',
      url: normalizeLeverApplyUrl(j, boardUrl),
      location: j.categories?.location || 'Remote / Global',
      atsType: 'lever'
    }));
  }

  if (atsType === 'ashby') {
    const slug = extractSlugFromPath(boardUrl);
    if (!slug) return [];
    const res = await fetchImpl(`https://api.ashbyhq.com/posting-api/job-board/${encodeURIComponent(slug)}`, {
      headers: { Accept: 'application/json' },
      signal: AbortSignal.timeout(25000)
    });
    if (!res.ok) return [];
    const data = await res.json();
    if (!Array.isArray(data.jobs)) return [];
    return data.jobs.map((j: any) => ({
      title: j.title || 'Open Role',
      url: normalizeAshbyApplyUrl(j, boardUrl),
      location: j.location || (j.isRemote ? 'Remote' : 'Global'),
      atsType: 'ashby'
    }));
  }

  return [];
}
