import { withOwner } from '@/lib/owner';
import { NextResponse } from 'next/server';
async function handlePOST() {
  return NextResponse.json(
    {
      error:
        'Answer questions through your learning session so they are checked against the saved lesson and progress is recorded.',
    },
    { status: 410 },
  );
}

export const POST = withOwner(handlePOST);
