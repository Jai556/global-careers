import { NextRequest, NextResponse } from 'next/server';
import { authenticateRunnerRequest } from '@/lib/runnerAuth';
import {
  ATS_CONFIG_REGISTRY,
  computeAtsConfigEtag,
  isRunnerVersionBelowMin
} from '@/lib/atsConfigRegistry';
import { getErrorMessage } from '@/lib/errorMessage';

export const dynamic = 'force-dynamic';

/**
 * GET /api/runner/ats-config
 * Delivers versioned ATS DOM selectors, security-code rules, positive confirmation checks,
 * and blocker/CAPTCHA detectors to authenticated desktop runners with ETag caching.
 */
export async function GET(req: NextRequest) {
  try {
    const runnerUser = await authenticateRunnerRequest(req);
    if (!runnerUser) {
      return NextResponse.json(
        { error: 'Unauthorized runner key' },
        { status: 401 }
      );
    }

    const runnerVersion = req.headers.get('x-runner-version');
    const updateRequired = isRunnerVersionBelowMin(
      runnerVersion,
      ATS_CONFIG_REGISTRY.minRunnerVersion
    );

    const payload = {
      ...ATS_CONFIG_REGISTRY,
      updateRequired
    };

    const etag = computeAtsConfigEtag(ATS_CONFIG_REGISTRY);
    const headers = {
      ETag: etag,
      'Cache-Control': 'private, max-age=300',
      Vary: 'Authorization, x-runner-version'
    };

    const ifNoneMatch = req.headers.get('if-none-match');
    if (ifNoneMatch) {
      const normalized = ifNoneMatch.replace(/^W\//, '').trim();
      if (normalized === etag || normalized === '*') {
        return new NextResponse(null, { status: 304, headers });
      }
    }

    return NextResponse.json(payload, { status: 200, headers });
  } catch (error) {
    return NextResponse.json(
      { error: getErrorMessage(error) || 'Failed to load ATS config registry' },
      { status: 500 }
    );
  }
}
