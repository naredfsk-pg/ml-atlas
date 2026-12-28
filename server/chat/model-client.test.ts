import { afterEach, describe, expect, it, vi } from 'vitest';
import { readConfig } from './config.ts';
import type { Upstream } from './config.ts';
import { endSse, sendDelta, startFakeUpstream, startSse } from './fixtures/fake-upstream.ts';
import type { FakeUpstream, Respond } from './fixtures/fake-upstream.ts';
import { buildMessages, streamCompletion } from './model-client.ts';

let fake: FakeUpstream | undefined;
afterEach(async () => {
  await fake?.close();
  fake = undefined;
});

async function upstreamFor(respond: Respond, extra: Partial<Upstream> = {}): Promise<Upstream> {
  fake = await startFakeUpstream(respond);
  const config = readConfig({ CHAT_BASE_URL: fake.baseUrl, CHAT_MODEL: 'm' });
  return { ...(config.upstream as Upstream), ...extra };
}

async function collect(upstream: Upstream): Promise<string[]> {
  const deltas: string[] = [];
  for await (const delta of streamCompletion(upstream, [], new AbortController().signal)) deltas.push(delta);
  return deltas;
}

describe('streamCompletion', () => {
  it('keeps a Thai character split across network chunks intact', async () => {
    const payload = Buffer.from(`data: ${JSON.stringify({ choices: [{ delta: { content: 'กข' } }] })}\n\ndata: [DONE]`);
    const cut = payload.indexOf(Buffer.from('ข')) + 1; // inside the 3-byte sequence
    const upstream = await upstreamFor(async (response) => {
      startSse(response);
      response.write(payload.subarray(0, cut));
      await new Promise((resolve) => setTimeout(resolve, 30));
      response.end(payload.subarray(cut));
    });
    expect(await collect(upstream)).toEqual(['กข']);
  });

  it('sends the key only when configured and calls {base}/chat/completions', async () => {
    const respond: Respond = (response) => {
      startSse(response);
      sendDelta(response, 'a');
      endSse(response);
    };
    const upstream = await upstreamFor(respond);
    await collect(upstream);
    await collect({ ...upstream, apiKey: 'fake-key' });
    expect(fake?.calls.map((call) => call.headers.authorization)).toEqual([undefined, 'Bearer fake-key']);
    expect(fake?.calls[0]?.path).toBe('/v1/chat/completions');
    expect(JSON.parse(fake?.calls[0]?.body ?? '{}')).toEqual({ model: 'm', messages: [], stream: true });
  });

  it.each<[string, Respond]>([
    ['non-2xx', (response) => void response.writeHead(401).end('secret detail')],
    ['empty stream', (response) => (startSse(response), endSse(response))],
    ['closed before [DONE]', (response) => (startSse(response), sendDelta(response, 'a'), void response.end())],
    ['error chunk', (response) => (startSse(response), void response.end('data: {"error":{"message":"x"}}\n\n'))],
    ['invalid JSON', (response) => (startSse(response), void response.end('data: {nope\n\n'))],
    ['redirect', (response) => void response.writeHead(307, { location: 'http://127.0.0.1:1/' }).end()],
  ])('%s is upstream_error', async (_name, respond) => {
    const upstream = await upstreamFor(respond);
    await expect(collect(upstream)).rejects.toMatchObject({ code: 'upstream_error', message: 'upstream_error' });
  });

  it('refused connection is upstream_error', async () => {
    const upstream = await upstreamFor(() => undefined);
    await expect(collect({ ...upstream, url: 'http://127.0.0.1:1/v1/chat/completions' })).rejects.toMatchObject({
      code: 'upstream_error',
    });
  });

  it('times out waiting for the first delta and aborts upstream', async () => {
    const upstream = await upstreamFor((response) => startSse(response), { firstTokenTimeoutMs: 100 });
    await expect(collect(upstream)).rejects.toMatchObject({ code: 'upstream_timeout' });
    await fake?.calls[0]?.aborted;
  });

  it('times out between deltas with the idle timeout, not the first-token one', async () => {
    const upstream = await upstreamFor(
      (response) => (startSse(response), sendDelta(response, 'a')),
      { firstTokenTimeoutMs: 60_000, idleTimeoutMs: 100 },
    );
    await expect(collect(upstream)).rejects.toMatchObject({ code: 'upstream_timeout' });
    await fake?.calls[0]?.aborted;
  });

  it('skips empty data lines', async () => {
    const upstream = await upstreamFor((response) => {
      startSse(response);
      response.write('data:\n\ndata: \r\n\n');
      sendDelta(response, 'a');
      response.end('data:\n\ndata: [DONE]\n\n');
    });
    expect(await collect(upstream)).toEqual(['a']);
  });

  it('does not time out while deltas keep arriving', async () => {
    const upstream = await upstreamFor(
      async (response) => {
        startSse(response);
        for (let i = 0; i < 5; i += 1) {
          await new Promise((resolve) => setTimeout(resolve, 200));
          sendDelta(response, 'a');
        }
        endSse(response);
      },
      // Shorter than the whole stream (1 s), far longer than one gap.
      { firstTokenTimeoutMs: 800, idleTimeoutMs: 800 },
    );
    expect(await collect(upstream)).toHaveLength(5);
  });
});

describe('a very long data line', () => {
  afterEach(() => vi.unstubAllGlobals());

  // Stubbed fetch: a real socket would merge the small pieces.
  it('delivered in small pieces is read in linear time', async () => {
    const content = 'a'.repeat(1024 * 1024);
    const payload = new TextEncoder().encode(
      `data: ${JSON.stringify({ choices: [{ delta: { content } }] })}\n\ndata: [DONE]\n\n`,
    );
    let offset = 0;
    const body = new ReadableStream<Uint8Array>({
      pull(controller) {
        if (offset >= payload.length) return controller.close();
        controller.enqueue(payload.subarray(offset, (offset += 64)));
      },
    });
    vi.stubGlobal('fetch', async () => new Response(body));
    const upstream = readConfig({ CHAT_BASE_URL: 'http://unused.invalid/v1', CHAT_MODEL: 'm' }).upstream as Upstream;
    const started = performance.now();
    expect((await collect(upstream))[0]).toHaveLength(content.length);
    expect(performance.now() - started).toBeLessThan(2000);
  }, 30_000);
});

describe('buildMessages', () => {
  it('numbers sections, keeps the question last and strips old markers from history', () => {
    const messages = buildMessages(
      {
        question: 'q',
        locale: 'en',
        lessonId: null,
        history: [{ role: 'assistant', content: 'old [S3] answer' }],
        snapshot: { vizId: 'weighted-sum', stepIndex: 1, stepCount: 3, stepName: 'Multiply', inputs: [], values: [] },
      },
      [{ lessonId: 'a', locale: 'en', anchor: null, title: 'T', heading: 'H', aliases: [], url: '/', text: 'body' }],
    );
    expect(messages[0]?.content).toContain('[S1] T > H\nbody');
    expect(messages[0]?.content).toContain('"stepName":"Multiply"');
    expect(messages[1]).toEqual({ role: 'assistant', content: 'old  answer' });
    expect(messages.at(-1)).toEqual({ role: 'user', content: 'q' });
  });
});

describe('readConfig', () => {
  it('is unconfigured without base URL or model', () => {
    expect(readConfig({}).upstream).toBeNull();
    expect(readConfig({ CHAT_BASE_URL: 'http://localhost/v1', CHAT_MODEL: '' }).upstream).toBeNull();
    expect(readConfig({ CHAT_MODEL: 'm' }).upstream).toBeNull();
  });

  it.each([
    ['http://localhost:11434/v1', false],
    ['http://127.0.0.2/v1', false],
    ['http://[::1]:9/v1', false],
    ['http://host.docker.internal:9/v1', false],
    ['https://api.example.com/v1', true],
    ['http://127.0.0.1.example.com/v1', true],
    ['http://mock-model:8788/v1', true],
  ])('%s external=%s', (url, external) => {
    expect(readConfig({ CHAT_BASE_URL: url, CHAT_MODEL: 'm' }).upstream?.external).toBe(external);
  });

  it.each(['not-a-url-secret', 'ftp://secret-host/', 'http://user:secret@host/v1'])(
    'refuses %s without echoing it',
    (url) => {
      expect(() => readConfig({ CHAT_BASE_URL: url })).toThrow(/CHAT_BASE_URL/);
      expect(() => readConfig({ CHAT_BASE_URL: url })).not.toThrow(/secret/);
    },
  );

  const legacy = {
    OMNIROUTE_API_URL: 'https://legacy.example/v1',
    OMNIROUTE_MODEL_NAME: 'legacy-model',
    OMNIROUTE_API_KEY: 'legacy-key',
  };

  it('falls back to OMNIROUTE_* when CHAT_BASE_URL is unset', () => {
    expect(readConfig(legacy).upstream).toMatchObject({
      url: 'https://legacy.example/v1/chat/completions',
      model: 'legacy-model',
      apiKey: 'legacy-key',
    });
    expect(readConfig({ ...legacy, CHAT_MODEL: 'mine', CHAT_API_KEY: '' }).upstream).toMatchObject({
      model: 'mine',
      apiKey: null,
    });
  });

  it('uses no OMNIROUTE_* value at all once CHAT_BASE_URL is set', () => {
    const own = { ...legacy, CHAT_BASE_URL: 'https://own.example/v1' };
    expect(readConfig(own).upstream).toBeNull();
    expect(readConfig({ ...own, CHAT_MODEL: 'mine' }).upstream).toMatchObject({ model: 'mine', apiKey: null });
    expect(readConfig({ ...legacy, CHAT_BASE_URL: '' }).upstream).toBeNull();
  });

  it('names the variable that holds a bad URL', () => {
    expect(() => readConfig({ OMNIROUTE_API_URL: 'nonsense' })).toThrow(/OMNIROUTE_API_URL/);
  });

  it.each(['CHAT_FIRST_TOKEN_TIMEOUT_MS', 'CHAT_IDLE_TIMEOUT_MS'])('caps %s at what fetch can honour', (name) => {
    expect(() => readConfig({ [name]: '300001' })).toThrow(name);
    expect(() => readConfig({ [name]: '300000' })).not.toThrow();
  });

  it.each([
    [undefined, true],
    ['', true],
    ['127.0.0.1', true],
    ['::1', true],
    ['localhost', true],
    ['0.0.0.0', false],
    ['192.168.1.10', false],
  ])('checks Host when ML_ATLAS_BIND=%s: %s', (bind, checked) => {
    expect(readConfig({ ML_ATLAS_BIND: bind }).allowedHosts !== null).toBe(checked);
  });

  it('refuses a non-integer timeout', () => {
    expect(() => readConfig({ CHAT_IDLE_TIMEOUT_MS: '30s' })).toThrow(/CHAT_IDLE_TIMEOUT_MS/);
  });
});
