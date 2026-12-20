import { test } from 'node:test';
import assert from 'node:assert/strict';
import { NextRequest } from 'next/server';
import { encode } from 'next-auth/jwt';
import { authOptions } from '../src/lib/auth';
import { allowGoogleOwner, hasOwnerSession, withOwner } from '../src/lib/owner';
import { proxy } from '../src/proxy';
import { GET } from '../src/app/api/documents/route';
import { ownerRequests } from './owner-request';

const site = 'http://localhost';
const owner = 'owner@example.test';
const google = { provider: 'google' };

test('only Google’s verified owner can sign in', async (t) => {
  await ownerRequests(t);
  assert.equal(authOptions.callbacks?.signIn, allowGoogleOwner);
  const profile = { email: owner.toUpperCase(), email_verified: true };
  assert.equal(allowGoogleOwner({ account: google, profile }), true);
  for (const email of [
    'another@example.test',
    'owner+alias@example.test',
    owner + '.other',
    '',
    undefined,
  ]) {
    assert.equal(
      allowGoogleOwner({ account: google, profile: { ...profile, email } }),
      false,
    );
  }
  for (const email_verified of [false, undefined, 'true', 1]) {
    assert.equal(
      allowGoogleOwner({
        account: google,
        profile: { ...profile, email_verified },
      }),
      false,
    );
  }
  assert.equal(allowGoogleOwner({ account: google }), false);
  assert.equal(allowGoogleOwner({ account: null, profile }), false);
  assert.equal(
    allowGoogleOwner({ account: { provider: 'other' }, profile }),
    false,
  );
});

test('missing owner or secret fails closed', async (t) => {
  const request = (await ownerRequests(t))(site);
  delete process.env.MNEMO_OWNER_EMAIL;
  assert.equal(await hasOwnerSession(request), false);
  assert.equal(
    allowGoogleOwner({
      account: google,
      profile: { email: owner, email_verified: true },
    }),
    false,
  );
  process.env.MNEMO_OWNER_EMAIL = owner;
  delete process.env.NEXTAUTH_SECRET;
  assert.equal(await hasOwnerSession(request), false);
});

test('signed-out pages redirect and auth endpoints stay reachable', async () => {
  for (const path of ['/', '/learn/deck?slide=3', '/workbench/deck/topic']) {
    const response = await proxy(new NextRequest(site + path));
    assert.equal(response.status, 307);
    const location = new URL(response.headers.get('location')!);
    assert.equal(location.pathname, '/sign-in');
    assert.equal(location.searchParams.get('callbackUrl') ?? '/', path);
  }
  for (const path of [
    '/sign-in',
    '/api/auth/providers',
    '/api/auth/callback/google',
  ]) {
    assert.equal(
      (await proxy(new NextRequest(site + path))).headers.get(
        'x-middleware-next',
      ),
      '1',
    );
  }
});

test('signed-out API calls are refused by both proxy and route', async () => {
  const req = new NextRequest(site + '/api/documents');
  for (const response of [await proxy(req), await GET(req)]) {
    assert.equal(response.status, 401);
    assert.match(response.headers.get('cache-control')!, /no-store/);
    assert.ok((await response.json()).error);
  }
  assert.equal(
    (await proxy(new NextRequest(site + '/api/author'))).status,
    401,
  );
});

test('a valid session for a different address cannot access the library', async (t) => {
  const request = await ownerRequests(t, 'someone-else@example.test');
  const req = request(site + '/api/documents');
  assert.equal((await proxy(req)).status, 401);
  assert.equal((await GET(req)).status, 401);
  assert.equal((await proxy(request(site))).status, 307);
});

test('expired or malformed cookies are denied before running a handler', async (t) => {
  const request = await ownerRequests(t);
  const handler = withOwner(async () => {
    throw new Error('unexpected study request');
  });
  const expired = await encode({
    token: { email: owner },
    secret: process.env.NEXTAUTH_SECRET!,
    maxAge: -120,
  });
  for (const value of [expired, 'invalid']) {
    const req = request(site);
    req.cookies.set('next-auth.session-token', value);
    assert.equal((await handler(req)).status, 401);
  }
});

test('the owner can open study pages and protected handlers', async (t) => {
  const request = await ownerRequests(t);
  assert.equal(
    (await proxy(request(site))).headers.get('x-middleware-next'),
    '1',
  );
  assert.equal(
    (await proxy(request(site + '/sign-in'))).headers.get('location'),
    site + '/',
  );
  const handler = withOwner(async () => new Response(null, { status: 204 }));
  assert.equal((await handler(request(site))).status, 204);
});
