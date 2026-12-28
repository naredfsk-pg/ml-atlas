import { request as httpRequest } from 'node:http';
import { fileURLToPath } from 'node:url';
import Fastify from 'fastify';
import type { FastifyInstance } from 'fastify';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { ChatRequest, ChatStreamEvent } from '../../src/contracts/chat.ts';
import { readConfig } from './config.ts';
import { endSse, sendDelta, startFakeUpstream, startSse } from './fixtures/fake-upstream.ts';
import type { FakeUpstream, Respond } from './fixtures/fake-upstream.ts';
import { BODY_LIMIT_BYTES, buildApp } from './index.ts';
import type { LogEntry } from './index.ts';
import { loadLibrary } from './retrieve.ts';

const library = loadLibrary(fileURLToPath(new URL('./fixtures/chat-index.json', import.meta.url)));
const base: ChatRequest = { question: 'What is ATTN?', locale: 'en', history: [], lessonId: null, snapshot: null };

let app: FastifyInstance | undefined;
let fake: FakeUpstream | undefined;
let logs: LogEntry[] = [];
afterEach(async () => {
  await app?.close();
  await fake?.close();
  app = undefined;
  fake = undefined;
  logs = [];
});

async function start(respond: Respond | null, env: NodeJS.ProcessEnv = {}): Promise<string> {
  if (respond) fake = await startFakeUpstream(respond);
  const config = readConfig(fake ? { CHAT_BASE_URL: fake.baseUrl, CHAT_MODEL: 'm', ...env } : env);
  app = buildApp({ library, upstream: config.upstream, allowedHosts: config.allowedHosts, log: (entry) => logs.push(entry) });
  return app.listen({ host: '127.0.0.1', port: 0 });
}

const post = (url: string, body: unknown, init: RequestInit = {}): Promise<Response> =>
  fetch(`${url}/api/chat`, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: typeof body === 'string' ? body : JSON.stringify(body),
    ...init,
  });

const answerWith =
  (...deltas: string[]): Respond =>
  (response) => {
    startSse(response);
    for (const delta of deltas) sendDelta(response, delta);
    endSse(response);
  };

async function events(response: Response): Promise<ChatStreamEvent[]> {
  return (await response.text())
    .split('\n\n')
    .filter(Boolean)
    .map((block) => {
      const [event, data] = block.split('\n');
      return { event: event?.slice(7), data: JSON.parse(data?.slice(6) ?? '') } as ChatStreamEvent;
    });
}

describe('GET /api/chat/status', () => {
  it('reports unconfigured', async () => {
    const url = await start(null);
    const response = await fetch(`${url}/api/chat/status`);
    expect(response.headers.get('cache-control')).toBe('no-store');
    expect(await response.json()).toEqual({ mode: 'unconfigured' });
  });

  it('reports ready and nothing else about the configuration', async () => {
    const url = await start(answerWith('a'), { CHAT_API_KEY: 'fake-key' });
    expect(await (await fetch(`${url}/api/chat/status`)).json()).toEqual({ mode: 'ready', external: false });
  });
});

describe('POST /api/chat validation', () => {
  const turn = { role: 'user', content: 'x' };
  const snapshot = { vizId: 'v', stepIndex: 0, stepCount: 3, stepName: 's', inputs: [], values: [] };

  it.each<[string, unknown]>([
    ['empty question', { ...base, question: '   ' }],
    ['long question', { ...base, question: 'x'.repeat(2001) }],
    ['bad locale', { ...base, locale: 'fr' }],
    ['9 history turns', { ...base, history: Array(9).fill(turn) }],
    ['long history content', { ...base, history: [{ role: 'user', content: 'x'.repeat(4001) }] }],
    ['system role', { ...base, history: [{ role: 'system', content: 'x' }] }],
    ['extra field', { ...base, model: 'other' }],
    ['unknown lesson', { ...base, lessonId: 'nope' }],
    ['21 snapshot values', { ...base, snapshot: { ...snapshot, values: Array(21).fill({ label: 'a', value: 'b' }) } }],
    ['long snapshot value', { ...base, snapshot: { ...snapshot, inputs: [{ label: 'a', value: 'b'.repeat(51) }] } }],
    ['extra snapshot field', { ...base, snapshot: { ...snapshot, html: 'x' } }],
    ['missing field', { question: 'x', locale: 'en' }],
    ['broken JSON', '{"question":'],
  ])('400 invalid_request for %s', async (_name, body) => {
    const url = await start(answerWith('a'));
    const response = await post(url, body);
    expect(response.status).toBe(400);
    expect(await response.json()).toEqual({ error: { code: 'invalid_request' } });
    expect(fake?.calls).toHaveLength(0);
  });

  it('accepts the exact limits', async () => {
    const url = await start(answerWith('a'));
    const response = await post(url, {
      ...base,
      question: ` ${'ก'.repeat(2000)} `,
      history: Array(8).fill({ role: 'user', content: 'x'.repeat(4000) }),
    });
    expect(response.status).toBe(200);
  });

  it.each(['text/plain', 'application/x-www-form-urlencoded'])('rejects content type %s', async (type) => {
    const url = await start(answerWith('a'));
    const response = await post(url, base, { headers: { 'content-type': type } });
    expect(response.status).toBe(400);
    expect(fake?.calls).toHaveLength(0);
  });

  it('413 payload_too_large above 128 KiB', async () => {
    const url = await start(answerWith('a'));
    const response = await post(url, { ...base, question: 'x'.repeat(BODY_LIMIT_BYTES) });
    expect(response.status).toBe(413);
    expect(await response.json()).toEqual({ error: { code: 'payload_too_large' } });
  });

  it('503 chat_unconfigured', async () => {
    const url = await start(null);
    const response = await post(url, base);
    expect(response.status).toBe(503);
    expect(await response.json()).toEqual({ error: { code: 'chat_unconfigured' } });
  });
});

describe('POST /api/chat streaming', () => {
  it('streams deltas, then only real cited sources, then done', async () => {
    const url = await start(answerWith('See [S', '1] ', 'and [S99] and [S0].'));
    const response = await post(url, base);
    expect(response.status).toBe(200);
    expect(response.headers.get('content-type')).toContain('text/event-stream');
    expect(response.headers.get('cache-control')).toBe('no-store');
    expect(response.headers.get('x-accel-buffering')).toBe('no');
    const received = await events(response);
    expect(received.map((e) => e.event)).toEqual(['delta', 'delta', 'delta', 'sources', 'done']);
    expect(received[3]?.data).toEqual({
      sources: [
        {
          id: 'S1',
          lessonId: 'attention',
          anchor: null,
          title: 'Attention',
          heading: 'Attention',
          url: '/en/lessons/attention/',
        },
      ],
    });
  });

  it('returns empty sources when nothing from the library was sent', async () => {
    const url = await start(answerWith('General [S1] answer'));
    const received = await events(await post(url, { ...base, question: 'zzqx' }));
    expect(received.at(-2)?.data).toEqual({ sources: [] });
  });

  it('cites the previous topic for a follow-up, while the model still gets the question as asked', async () => {
    const url = await start(answerWith('Because [S1].'));
    const history = [{ role: 'user', content: 'What is ATTN?' }, { role: 'assistant', content: 'A mechanism.' }];
    const received = await events(await post(url, { ...base, question: 'and why is that?', history }));
    expect(received.at(-2)?.data).toMatchObject({ sources: [{ id: 'S1', lessonId: 'attention' }] });
    const sent = JSON.parse(fake?.calls[0]?.body ?? '{}') as { messages: unknown[] };
    expect(sent.messages.at(-1)).toEqual({ role: 'user', content: 'and why is that?' });
  });

  it('sends each delta before upstream finishes', async () => {
    let release = (): void => undefined;
    const url = await start(async (response) => {
      startSse(response);
      sendDelta(response, 'first');
      await new Promise<void>((resolve) => (release = resolve));
      endSse(response);
    });
    const reader = (await post(url, base)).body!.getReader();
    expect(new TextDecoder().decode((await reader.read()).value)).toContain('"first"');
    release();
    await reader.cancel();
  });

  it.each<[number, string, Respond]>([
    [502, 'upstream_error', (response) => void response.writeHead(500).end('internal trace')],
    [502, 'upstream_error', (response) => (startSse(response), endSse(response))],
    [504, 'upstream_timeout', (response) => startSse(response)],
  ])('before the first delta answers %i %s', async (status, code, respond) => {
    // Only the timeout case gets a short limit; on a busy machine it would beat the 502 cases.
    const url = await start(respond, status === 504 ? { CHAT_FIRST_TOKEN_TIMEOUT_MS: '100' } : {});
    const response = await post(url, base);
    expect(response.status).toBe(status);
    expect(response.headers.get('content-type')).toContain('application/json');
    expect(await response.json()).toEqual({ error: { code } });
  });

  it.each<[string, Respond]>([
    ['upstream_error', (response) => (startSse(response), sendDelta(response, 'a'), void setTimeout(() => response.destroy(), 30))],
    ['upstream_timeout', (response) => (startSse(response), sendDelta(response, 'a'))],
  ])('mid-stream ends with error %s and no sources or done', async (code, respond) => {
    const url = await start(respond, { CHAT_IDLE_TIMEOUT_MS: '150' });
    const response = await post(url, base);
    expect(response.status).toBe(200);
    const received = await events(response);
    expect(received).toEqual([
      { event: 'delta', data: { text: 'a' } },
      { event: 'error', data: { code } },
    ]);
    await vi.waitFor(() => expect(logs[0]?.code).toBe(code));
  });
});

describe('grouped citations', () => {
  const textOf = (received: ChatStreamEvent[]): string =>
    received.map((event) => (event.event === 'delta' ? event.data.text : '')).join('');

  it.each<[string, string[], string]>([
    ['in one delta', ['A [S1, S2] B [S3;S4,S99].'], 'A [S1][S2] B [S3][S4][S99].'],
    ['split across deltas', ['A [', 'S1', ', ', 'S', '2', '] B'], 'A [S1][S2] B'],
    ['split one character at a time', [...'x [S1,S2] y'], 'x [S1][S2] y'],
    ['left unfinished', ['see [S1, ', 'and [link](u) [S'], 'see [S1, and [link](u) [S'],
  ])('%s become one marker per id', async (_name, deltas, expected) => {
    const url = await start(answerWith(...deltas));
    const received = await events(await post(url, base));
    expect(textOf(received)).toBe(expected);
    expect(received.filter((e) => e.event === 'delta').every((e) => e.data.text !== '')).toBe(true);
    const cited = expected.match(/\[S[1-4]\]/g) ?? [];
    const sources = received.at(-2);
    expect(sources?.event === 'sources' && sources.data.sources.map((s) => `[${s.id}]`)).toEqual(cited);
  });

  it('releases held text before a mid-stream error', async () => {
    const url = await start((response) => {
      startSse(response);
      sendDelta(response, 'tail [S');
      response.end();
    });
    const received = await events(await post(url, base));
    expect(textOf(received)).toBe('tail [S');
    expect(received.at(-1)).toEqual({ event: 'error', data: { code: 'upstream_error' } });
  });
});

describe('Host check', () => {
  const send = (url: string, host: string, method = 'GET', path = '/api/chat/status') =>
    new Promise<{ status: number; body: string }>((resolve, reject) => {
      const outgoing = httpRequest(`${url}${path}`, { method, headers: { host } }, (response) => {
        let body = '';
        response.on('data', (chunk: Buffer) => (body += chunk.toString()));
        response.on('end', () => resolve({ status: response.statusCode ?? 0, body }));
      });
      outgoing.on('error', reject);
      outgoing.end();
    });

  it.each(['localhost', 'LOCALHOST:8080', '127.0.0.1:18080', '[::1]:8080'])('allows %s', async (host) => {
    const url = await start(answerWith('a'));
    expect((await send(url, host)).status).toBe(200);
  });

  it.each([
    'evil.example',
    'localhost.evil.example:8080',
    '127.0.0.1.evil.example',
    'evil.example@localhost',
    '127.0.0.2',
    '192.168.1.10:8080',
  ])('refuses %s on every route', async (host) => {
    const url = await start(answerWith('a'));
    for (const [method, path] of [['GET', '/api/chat/status'], ['POST', '/api/chat'], ['GET', '/other']]) {
      const response = await send(url, host, method, path);
      expect(response).toEqual({ status: 403, body: '{"error":{"code":"invalid_request"}}' });
    }
    expect(fake?.calls).toHaveLength(0);
  });

  it('accepts the loopback address the site is bound to, and no other', async () => {
    const url = await start(answerWith('a'), { ML_ATLAS_BIND: '127.0.0.2' });
    for (const host of ['127.0.0.2:8080', '127.0.0.2', 'localhost:8080']) {
      expect((await send(url, host)).status).toBe(200);
    }
    for (const host of ['127.0.0.3:8080', '127.0.0.2.evil.example', 'evil.example']) {
      expect((await send(url, host)).status).toBe(403);
    }
  });

  it('is off when the site is published beyond loopback', async () => {
    const url = await start(answerWith('a'), { ML_ATLAS_BIND: '0.0.0.0' });
    expect((await send(url, 'nas.home:8080')).status).toBe(200);
  });
});

describe('cancel reaches upstream', () => {
  // The default timeouts are 30 s, so only the client's abort can close upstream within the test.
  it.each<[string, Respond]>([
    ['before upstream headers', () => undefined],
    ['after upstream headers, before any delta', (response) => startSse(response)],
  ])('%s', async (_name, respond) => {
    const url = await start(respond);
    const controller = new AbortController();
    const upstreamCall = fake!.nextCall();
    const pending = post(url, base, { signal: controller.signal }).catch((error: Error) => error.name);
    const call = await upstreamCall;
    controller.abort();
    expect(await pending).toBe('AbortError');
    await call.aborted;
    await vi.waitFor(() => expect(logs).toMatchObject([{ status: 499, code: 'cancelled' }]));
  });

  it('after the SSE headers were sent', async () => {
    const url = await start((response) => (startSse(response), sendDelta(response, 'a')));
    const controller = new AbortController();
    const response = await post(url, base, { signal: controller.signal });
    await response.body!.getReader().read();
    controller.abort();
    await fake!.calls[0]!.aborted;
    await vi.waitFor(() => expect(logs).toMatchObject([{ status: 200, code: 'cancelled' }]));
  });

  // Evidence for watching reply.raw: the request's close event is not a disconnect signal.
  it('request close fires as soon as the body is read, reply close only at the end', async () => {
    const order: string[] = [];
    app = Fastify();
    app.post('/', async (request, reply) => {
      request.raw.on('close', () => order.push('request close'));
      reply.raw.on('close', () => order.push('reply close'));
      await new Promise((resolve) => setTimeout(resolve, 50));
      order.push(`responding, destroyed=${reply.raw.destroyed}`);
      return reply.send({});
    });
    const url = await app.listen({ host: '127.0.0.1', port: 0 });
    await new Promise<void>((resolve, reject) => {
      const outgoing = httpRequest(url, { method: 'POST', headers: { 'content-type': 'application/json' } });
      outgoing.on('response', (incoming) => incoming.resume().on('end', resolve));
      outgoing.on('error', reject);
      outgoing.end('{}');
    });
    await vi.waitFor(() => expect(order).toHaveLength(3));
    expect(order).toEqual(['request close', 'responding, destroyed=false', 'reply close']);
  });
});

describe('privacy', () => {
  const secrets = ['QUESTION-SECRET', 'ANSWER-SECRET', 'KEY-SECRET', 'UPSTREAM-SECRET', 'HISTORY-SECRET'];

  it('keeps prompt, answer, key and upstream detail out of logs and error payloads', async () => {
    const output: string[] = [];
    const spies = [process.stdout, process.stderr].map((stream) =>
      vi.spyOn(stream, 'write').mockImplementation((chunk) => (output.push(String(chunk)), true)),
    );
    let calls = 0;
    const url = await start(
      (response) => {
        calls += 1;
        if (calls === 1) return void response.writeHead(500).end('UPSTREAM-SECRET');
        startSse(response);
        sendDelta(response, 'ANSWER-SECRET');
        response.end('data: {"error":{"message":"UPSTREAM-SECRET"}}\n\n');
      },
      { CHAT_API_KEY: 'KEY-SECRET' },
    );
    const request = { ...base, question: 'QUESTION-SECRET', history: [{ role: 'user', content: 'HISTORY-SECRET' }] };
    const beforeStream = await (await post(url, request)).text();
    const midStream = await (await post(url, request)).text();
    const invalid = await (await post(url, '{"question":"QUESTION-SECRET', {})).text();
    await fetch(`${url}/api/chat/status?q=QUESTION-SECRET`);
    await vi.waitFor(() => expect(logs).toHaveLength(4));
    spies.forEach((spy) => spy.mockRestore());

    const logged = JSON.stringify(logs) + output.join('');
    for (const secret of secrets) expect(logged).not.toContain(secret);
    const errorPayloads = beforeStream + invalid + midStream.slice(midStream.indexOf('event: error'));
    for (const secret of secrets) expect(errorPayloads).not.toContain(secret);
  });
});
