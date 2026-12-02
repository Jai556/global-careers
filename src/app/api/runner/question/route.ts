import { NextRequest } from 'next/server';
import { createRunnerChallenge } from '@/lib/runnerChallenge';

/**
 * POST /api/runner/question
 * Registers a QUESTION challenge on TwoFactorChallenge and dispatches the candidate prompt on Telegram.
 */
export async function POST(req: NextRequest) {
  return createRunnerChallenge(req, 'QUESTION');
}
