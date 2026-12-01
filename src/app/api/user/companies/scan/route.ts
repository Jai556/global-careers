import { NextRequest, NextResponse } from 'next/server';
import { validateSafeUrl, detectAtsFromUrl } from '@/lib/security/urlValidator';
import { requireSessionUser } from '@/lib/auth/getAuthenticatedUser';

export const dynamic = 'force-dynamic';

export interface ScannedVacancy {
  title: string;
  url: string;
  location: string;
  atsType: string;
  matchesRole: boolean;
}

const BLACKLIST_URL_PARTS = [
  'privacy', 'terms', 'cookie', 'login', 'signin', 'sign-in', 'about',
  'benefits', 'press', 'blog', 'news', 'culture', 'values', 'contact',
  'help', 'support', 'pricing', 'docs', 'events', 'community', 'mailto:', 'javascript:'
];

const TECH_HINT_REGEX = /\b(engineer|developer|software|sde|backend|frontend|full[- ]?stack|python|java|typescript|react|node|platform|cloud|data|intern|ai|ml|devops|sre|qa|architect)\b/i;

function isDirectSingleJobUrl(url: string, atsType: string): boolean {
  const lower = url.toLowerCase();
  if (atsType === 'greenhouse') {
    return /\/jobs\/\d+/i.test(lower) || /gh_jid=\d+/i.test(lower);
  }
  if (atsType === 'lever') {
    return /jobs\.lever\.co\/[^\/]+\/[a-f0-9\-]{20,}/i.test(lower);
  }
  if (atsType === 'ashby') {
    return /jobs\.ashbyhq\.com\/[^\/]+\/[a-f0-9\-]{20,}/i.test(lower);
  }
  return false;
}

function extractGreenhouseToken(url: string): string | null {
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

function extractSlugFromPath(url: string): string | null {
  try {
    const parsed = new URL(url);
    const parts = parsed.pathname.split('/').filter(Boolean);
    return parts.length > 0 ? parts[0].toLowerCase() : null;
  } catch {
    return null;
  }
}

function stripTags(raw: string): string {
  return raw.replace(/<[^>]+>/g, ' ').replace(/&amp;/g, '&').replace(/&nbsp;/g, ' ').replace(/\s+/g, ' ').trim();
}

function scoreRoleMatch(title: string, targetRoles: string[]): boolean {
  const lowerTitle = title.toLowerCase();
  if (targetRoles.some(r => r && lowerTitle.includes(r.toLowerCase()))) return true;
  return TECH_HINT_REGEX.test(title);
}

/**
 * POST /api/user/companies/scan
 * Scans a manually added company career URL (Greenhouse, Lever, Ashby, or custom career page)
 * and returns open roles ready to preview and queue for the runner.
 */
export async function POST(req: NextRequest) {
  try {
    const { user: sessionUser, errorResponse } = await requireSessionUser();
    if (errorResponse || !sessionUser) return errorResponse!;

    const body = await req.json();
    const { careerUrl, targetRoles = ['Software Engineer', 'SDE', 'Backend', 'Developer'] } = body;

    if (!careerUrl || typeof careerUrl !== 'string') {
      return NextResponse.json({ error: 'careerUrl is required' }, { status: 400 });
    }

    const cleanUrl = careerUrl.trim();
    const isSafe = await validateSafeUrl(cleanUrl);
    if (!isSafe) {
      return NextResponse.json({ error: 'Restricted or unreachable career URL.' }, { status: 400 });
    }

    const atsType = detectAtsFromUrl(cleanUrl);

    if (isDirectSingleJobUrl(cleanUrl, atsType)) {
      return NextResponse.json({
        atsType,
        directLink: true,
        totalFound: 1,
        jobs: [{
          title: 'Direct Job Application Link',
          url: cleanUrl,
          location: 'Direct Posting',
          atsType,
          matchesRole: true
        }]
      });
    }

    let rawJobs: Array<{ title: string; url: string; location: string; atsType: string }> = [];

    if (atsType === 'greenhouse') {
      const token = extractGreenhouseToken(cleanUrl);
      if (token) {
        const res = await fetch(`https://boards-api.greenhouse.io/v1/boards/${encodeURIComponent(token)}/jobs`, {
          headers: { Accept: 'application/json' },
          signal: AbortSignal.timeout(10000)
        });
        if (res.ok) {
          const data = await res.json();
          rawJobs = (data.jobs || []).map((j: any) => ({
            title: j.title || 'Open Role',
            url: j.absolute_url || cleanUrl,
            location: j.location?.name || 'Remote / Global',
            atsType: 'greenhouse'
          }));
        }
      }
    } else if (atsType === 'lever') {
      const slug = extractSlugFromPath(cleanUrl);
      if (slug) {
        const res = await fetch(`https://api.lever.co/v0/postings/${encodeURIComponent(slug)}?mode=json`, {
          headers: { Accept: 'application/json' },
          signal: AbortSignal.timeout(10000)
        });
        if (res.ok) {
          const data = await res.json();
          if (Array.isArray(data)) {
            rawJobs = data.map((j: any) => ({
              title: j.text || 'Open Role',
              url: j.hostedUrl || j.applyUrl || cleanUrl,
              location: j.categories?.location || 'Remote / Global',
              atsType: 'lever'
            }));
          }
        }
      }
    } else if (atsType === 'ashby') {
      const slug = extractSlugFromPath(cleanUrl);
      if (slug) {
        const res = await fetch(`https://api.ashbyhq.com/posting-api/job-board/${encodeURIComponent(slug)}`, {
          headers: { Accept: 'application/json' },
          signal: AbortSignal.timeout(10000)
        });
        if (res.ok) {
          const data = await res.json();
          if (Array.isArray(data.jobs)) {
            rawJobs = data.jobs.map((j: any) => ({
              title: j.title || 'Open Role',
              url: j.jobUrl || j.applyUrl || cleanUrl,
              location: j.location || (j.isRemote ? 'Remote' : 'Global'),
              atsType: 'ashby'
            }));
          }
        }
      }
    }

    // Fallback or Custom Career Website HTML/JSON-LD scanner
    if (rawJobs.length === 0) {
      const pageRes = await fetch(cleanUrl, {
        headers: {
          'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0.0.0 Safari/537.36',
          Accept: 'text/html,application/xhtml+xml'
        },
        signal: AbortSignal.timeout(10000)
      });

      if (pageRes.ok) {
        // Re-verify final URL after redirects against SSRF
        if (pageRes.url && !(await validateSafeUrl(pageRes.url))) {
          return NextResponse.json({ error: 'Redirect target is not permitted.' }, { status: 400 });
        }

        const html = await pageRes.text();
        const baseObj = new URL(pageRes.url || cleanUrl);
        const seenUrls = new Set<string>();

        // 1. Parse JSON-LD JobPosting if present
        const ldMatches = html.matchAll(/<script[^>]*type=["']application\/ld\+json["'][^>]*>([\s\S]*?)<\/script>/gi);
        for (const match of ldMatches) {
          try {
            const parsed = JSON.parse(match[1]);
            const items = Array.isArray(parsed) ? parsed : [parsed];
            for (const item of items) {
              if (item?.['@type'] === 'JobPosting' && item.title) {
                const jobUrl = item.url ? new URL(item.url, baseObj).toString() : cleanUrl;
                if (!seenUrls.has(jobUrl)) {
                  seenUrls.add(jobUrl);
                  rawJobs.push({
                    title: String(item.title),
                    url: jobUrl,
                    location: item.jobLocation?.address?.addressLocality || 'Company Portal',
                    atsType: detectAtsFromUrl(jobUrl)
                  });
                }
              }
            }
          } catch {}
        }

        // 2. Parse <a href="..."> job links across custom career pages
        const anchorRegex = /<a\b[^>]*href=["']([^"']+)["'][^>]*>([\s\S]*?)<\/a>/gi;
        for (const m of html.matchAll(anchorRegex)) {
          const rawHref = m[1]?.trim();
          const linkText = stripTags(m[2] || '');
          if (!rawHref || linkText.length < 3 || linkText.length > 140) continue;

          let resolvedUrl: string;
          try {
            resolvedUrl = new URL(rawHref, baseObj).toString();
          } catch {
            continue;
          }

          const lowerUrl = resolvedUrl.toLowerCase();
          if (BLACKLIST_URL_PARTS.some(bad => lowerUrl.includes(bad))) continue;
          if (seenUrls.has(resolvedUrl)) continue;

          const looksLikeJobPath =
            /\/(jobs?|careers?|openings?|positions?|roles?|apply)\/[a-z0-9_\-%]+/i.test(resolvedUrl) ||
            /gh_jid=|ashby_jid=|lever\.co|greenhouse\.io|ashbyhq\.com|workdayjobs/i.test(lowerUrl);

          const looksLikeTechTitle = TECH_HINT_REGEX.test(linkText) && resolvedUrl !== cleanUrl;

          if (looksLikeJobPath || looksLikeTechTitle) {
            seenUrls.add(resolvedUrl);
            rawJobs.push({
              title: linkText,
              url: resolvedUrl,
              location: baseObj.hostname,
              atsType: detectAtsFromUrl(resolvedUrl)
            });
          }
        }
      }
    }

    const rolesList = Array.isArray(targetRoles) ? targetRoles : [];
    const formatted: ScannedVacancy[] = rawJobs
      .map(j => ({
        ...j,
        matchesRole: scoreRoleMatch(j.title, rolesList)
      }))
      .sort((a, b) => Number(b.matchesRole) - Number(a.matchesRole))
      .slice(0, 40);

    return NextResponse.json({
      atsType,
      directLink: false,
      totalFound: rawJobs.length,
      jobs: formatted
    });
  } catch (error: any) {
    console.error('[Company Scan Error]:', error);
    return NextResponse.json({ error: error.message || 'Failed to scan career URL' }, { status: 500 });
  }
}
