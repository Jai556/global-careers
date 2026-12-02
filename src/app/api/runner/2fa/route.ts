import { NextRequest } from 'next/server';
import { createRunnerChallenge } from '@/lib/runnerChallenge';

export async function POST(req: NextRequest) {
  return createRunnerChallenge(req);
}
