import { NextRequest, NextResponse } from 'next/server';
import { generateJobChatReply } from '@/lib/llmClient';

export async function POST(req: NextRequest) {
  try {
    const { messages, jobContext } = await req.json();

    if (!messages || !Array.isArray(messages) || messages.length === 0) {
      return NextResponse.json({ error: 'Messages are required' }, { status: 400 });
    }

    const reply = await generateJobChatReply(messages, jobContext || {});
    return NextResponse.json({
      content: reply.content,
      provider: reply.provider,
      model: reply.model
    });
  } catch (error: any) {
    console.error('[Chat API Error]:', error);
    return NextResponse.json({ error: error.message || 'Chat request failed' }, { status: 500 });
  }
}
