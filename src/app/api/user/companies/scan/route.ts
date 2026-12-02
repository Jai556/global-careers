import { NextRequest, NextResponse } from 'next/server';
import { validateSafeUrl, detectAtsFromUrl, isLoginGatedPortalUrl } from '@/lib/security/urlValidator';
import { requireUserSession } from '@/lib/authGuard';
import {
  discoverEmbeddedAtsUrlFromHtml,
  fetchAtsBoardJobs,
  ScannedJobItem
} from '@/lib/companyScanner';

export const dynamic = 'force-dynamic';

export interface ScannedVacancy extends ScannedJobItem {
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
    return /\/jobs\/\d+/i.test(lower) || /gh_jid=\d+/i.test(lower) || /token=\d+/i.test(lower);
  }
  if (atsType === 'lever') {
    return /jobs\.lever\.co\/[^\/]+\/[a-f0-9\-]{20,}/i.test(lower);
  }
  if (atsType === 'ashby') {
    return /jobs\.ashbyhq\.com\/[^\/]+\/[a-f0-9\-]{20,}/i.test(lower);
  }
  return false;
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
    const { user: sessionUser, errorResponse } = await requireUserSession();
    if (errorResponse || !sessionUser) return errorResponse!;

    const body = await req.json();
    const { careerUrl, targetRoles = ['Software Engineer', 'SDE', 'Backend', 'Developer'] } = body;

    if (!careerUrl || typeof careerUrl !== 'string') {
      return NextResponse.json({ error: 'careerUrl is required' }, { status: 400 });
    }

    const cleanUrl = careerUrl.trim();
    const isSafe = await validateSafeUrl(cleanUrl);
    if (!isSafe) {
      return NextResponse.json({ error: 'Please enter a valid, reachable company career page URL.' }, { status: 400 });
    }

    let atsType: string = detectAtsFromUrl(cleanUrl);
    const loginRequired = isLoginGatedPortalUrl(cleanUrl);

    if (isDirectSingleJobUrl(cleanUrl, atsType)) {
      return NextResponse.json({
        atsType,
        loginRequired,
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

    let rawJobs = await fetchAtsBoardJobs(cleanUrl, atsType);

    // Fallback or Custom Career Website HTML / Embedded ATS / JSON-LD scanner
    if (rawJobs.length === 0) {
      const pageRes = await fetch(cleanUrl, {
        headers: {
          'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0.0.0 Safari/537.36',
          Accept: 'text/html,application/xhtml+xml'
        },
        signal: AbortSignal.timeout(15000)
      });

      if (pageRes.ok) {
        if (pageRes.url && !(await validateSafeUrl(pageRes.url))) {
          return NextResponse.json({ error: 'This career page redirected to an invalid or unsupported destination.' }, { status: 400 });
        }

        const html = await pageRes.text();
        const pageUrl = pageRes.url || cleanUrl;

        // 1. Discover embedded Greenhouse/Lever/Ashby board URL (e.g. paytm.com/careers -> jobs.lever.co/paytm)
        const embeddedAtsUrl = discoverEmbeddedAtsUrlFromHtml(html, pageUrl);
        if (embeddedAtsUrl) {
          const detectedEmbedded = detectAtsFromUrl(embeddedAtsUrl);
          const embeddedJobs = await fetchAtsBoardJobs(embeddedAtsUrl, detectedEmbedded);
          if (embeddedJobs.length > 0) {
            rawJobs = embeddedJobs;
            atsType = detectedEmbedded;
          }
        }

        const baseObj = new URL(pageUrl);
        const seenUrls = new Set<string>();

        // 2. Parse JSON-LD JobPosting if present
        if (rawJobs.length === 0) {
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
        }

        // 3. Parse <a href="..."> job links across custom career pages
        if (rawJobs.length === 0) {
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
      loginRequired,
      directLink: false,
      totalFound: rawJobs.length,
      jobs: formatted
    });
  } catch (error: any) {
    console.error('[Company Scan Error]:', error);
    return NextResponse.json({ error: error.message || 'Failed to scan career URL' }, { status: 500 });
  }
}
