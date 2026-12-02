import { NextRequest } from 'next/server';
import { acknowledgeRunnerChallenge, pollRunnerChallenge } from '@/lib/runnerChallenge';

export async function GET(
  req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  const { id } = await context.params;
  return pollRunnerChallenge(req, id);
}

export async function POST(
  req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  const { id } = await context.params;
  return acknowledgeRunnerChallenge(req, id);
}
