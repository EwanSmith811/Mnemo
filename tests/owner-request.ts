import { randomBytes } from 'node:crypto';
import type { TestContext } from 'node:test';
import { encode } from 'next-auth/jwt';
import { NextRequest } from 'next/server';

// Exercise the real NextAuth cookie reader even in the isolated route tests.
export async function ownerRequests(
  t: TestContext,
  email = 'owner@example.test',
) {
  const secret = randomBytes(48).toString('hex');
  const config = {
    NEXTAUTH_URL: 'http://localhost',
    NEXTAUTH_SECRET: secret,
    MNEMO_OWNER_EMAIL: 'owner@example.test',
  };
  for (const [key, value] of Object.entries(config)) {
    const old = process.env[key];
    process.env[key] = value;
    t.after(() => {
      if (old === undefined) delete process.env[key];
      else process.env[key] = old;
    });
  }
  const token = await encode({ token: { sub: 'test-user', email }, secret });
  return (url: string, init?: ConstructorParameters<typeof NextRequest>[1]) => {
    const req = new NextRequest(url, init);
    req.cookies.set('next-auth.session-token', token);
    return req;
  };
}
