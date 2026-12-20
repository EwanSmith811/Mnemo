import assert from 'node:assert/strict';
import { once } from 'node:events';
import type { AddressInfo } from 'node:net';
import { test, type TestContext } from 'node:test';
import { ownerRequests } from './owner-request';
import { WebSocket, WebSocketServer } from 'ws';
import { POST } from '../src/app/api/tts/route';
import { generateRealtimeSpeech } from '../src/lib/realtime-speech';

async function mockProvider(
  t: TestContext,
  respond: (socket: WebSocket) => void,
) {
  const server = new WebSocketServer({ host: '127.0.0.1', port: 0 });
  t.after(async () => {
    for (const socket of server.clients) socket.terminate();
    await new Promise<void>((resolve) => server.close(() => resolve()));
  });
  await once(server, 'listening');
  const requests: Array<{
    url: string | undefined;
    auth: string | undefined;
    body: {
      type: string;
      response: {
        conversation: string;
        output_modalities: string[];
        audio: { output: unknown & { voice: string } };
        input: { content: { text: string }[] }[];
        instructions: string;
      };
    };
  }> = [];
  server.on('connection', (socket, request) => {
    socket.send(JSON.stringify({ type: 'session.created' }));
    socket.once('message', (raw) => {
      requests.push({
        url: request.url,
        auth: request.headers.authorization,
        body: JSON.parse(raw.toString()),
      });
      respond(socket);
    });
  });
  const { port } = server.address() as AddressInfo;
  return { requests, url: new URL(`ws://127.0.0.1:${port}/v1/realtime`) };
}

const pcm = Buffer.from([1, 2, 3, 4]);

function done(socket: WebSocket, status: string, withAudio = true) {
  if (withAudio) {
    for (const chunk of [pcm.subarray(0, 2), pcm.subarray(2)]) {
      socket.send(
        JSON.stringify({
          type: 'response.output_audio.delta',
          delta: chunk.toString('base64'),
        }),
      );
    }
  }
  socket.send(JSON.stringify({ type: 'response.done', response: { status } }));
}

test('concept-map narration sends original passage and produces a playable PCM WAV container', async (t) => {
  const { url, requests } = await mockProvider(t, (socket) =>
    done(socket, 'completed'),
  );
  const text = 'First build the bridge. Then test it.';
  const wav = await generateRealtimeSpeech(
    { text, voiceId: 'male', style: 'story' },
    { url, apiKey: 'test' },
  );
  assert.equal(requests.length, 1);
  const [{ url: path, auth, body }] = requests;
  assert.equal(path, '/v1/realtime?model=gpt-realtime-2.1-mini');
  assert.equal(auth, 'Bearer test');
  assert.equal(body.type, 'response.create');
  assert.equal(body.response.conversation, 'none');
  assert.deepEqual(body.response.output_modalities, ['audio']);
  assert.deepEqual(body.response.audio.output, {
    format: { type: 'audio/pcm', rate: 24_000 },
    voice: 'cedar',
  });
  assert.equal(body.response.input[0].content[0].text, text);
  assert.match(body.response.instructions, /deadpan/);
  assert.equal(wav.toString('ascii', 0, 4), 'RIFF');
  assert.equal(wav.readUInt32LE(4), wav.length - 8);
  assert.equal(wav.toString('ascii', 8, 16), 'WAVEfmt ');
  assert.equal(wav.readUInt16LE(20), 1);
  assert.equal(wav.readUInt16LE(22), 1);
  assert.equal(wav.readUInt32LE(24), 24_000);
  assert.equal(wav.readUInt16LE(34), 16);
  assert.equal(wav.readUInt32LE(40), pcm.length);
  assert.deepEqual(wav.subarray(44), pcm);
});

test('verbal study preserves the selected voice without story delivery', async (t) => {
  const { url, requests } = await mockProvider(t, (socket) =>
    done(socket, 'completed'),
  );
  await generateRealtimeSpeech(
    { text: 'Try a new example.', voiceId: 'woman' },
    { url, apiKey: 'test' },
  );
  assert.equal(requests[0].body.response.audio.output.voice, 'coral');
  assert.doesNotMatch(requests[0].body.response.instructions, /deadpan/);
});

test('an incomplete response never returns partial audio', async (t) => {
  const { url } = await mockProvider(t, (socket) => done(socket, 'incomplete'));
  await assert.rejects(
    generateRealtimeSpeech({ text: 'Example.' }, { url, apiKey: 'test' }),
    /did not complete/,
  );
});

test('a completed response with no audio is rejected', async (t) => {
  const { url } = await mockProvider(t, (socket) =>
    done(socket, 'completed', false),
  );
  await assert.rejects(
    generateRealtimeSpeech({ text: 'Example.' }, { url, apiKey: 'test' }),
    /Incomplete speech audio/,
  );
});

test('timeouts are bounded and empty or malformed requests never reach the provider', async (t) => {
  const ownerRequest = await ownerRequests(t);
  const { url } = await mockProvider(t, () => {});
  await assert.rejects(
    generateRealtimeSpeech(
      { text: 'Example.' },
      { url, apiKey: 'test', timeoutMs: 75 },
    ),
    /timed out/,
  );
  for (const body of [
    '{"text":" "}',
    '{"text":500}',
    '{',
    JSON.stringify({ text: 'x'.repeat(4097) }),
  ]) {
    const request = ownerRequest('http://localhost/api/tts', {
      method: 'POST',
      body,
    });
    assert.equal((await POST(request)).status, 400);
  }
});
