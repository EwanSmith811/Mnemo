import { withOwner } from '@/lib/owner';
import { NextRequest, NextResponse } from 'next/server';
import { generateRealtimeSpeech } from '@/lib/realtime-speech';

export const runtime = 'nodejs';
export const maxDuration = 60;

async function handlePOST(request: NextRequest) {
  const body = await request.json().catch(() => null);
  const { text, voiceId, style } = body ?? {};
  if (typeof text !== 'string' || !text.trim() || text.length > 4096) {
    return NextResponse.json(
      { error: 'Speech requires between 1 and 4,096 characters.' },
      { status: 400 },
    );
  }

  try {
    if (!process.env.OPENAI_API_KEY) throw new Error('Missing OPENAI_API_KEY.');
    const wav = await generateRealtimeSpeech(
      { text, voiceId, style, signal: request.signal },
      {
        apiKey: process.env.OPENAI_API_KEY,
        model: process.env.OPENAI_REALTIME_TTS_MODEL,
      },
    );
    return new NextResponse(new Uint8Array(wav), {
      headers: { 'Content-Type': 'audio/wav', 'Cache-Control': 'no-store' },
    });
  } catch (error) {
    console.error('Speech generation failed:', error);
    return NextResponse.json(
      { error: 'Could not generate speech. Please try again.' },
      { status: 502 },
    );
  }
}

export const POST = withOwner(handlePOST);
